import { OAuth2Client } from 'google-auth-library'
import { randomBytes } from 'crypto'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool } from './db'

const router = express.Router()
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
})
const JWT_SECRET = process.env.JWT_SECRET

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is missing from the environment variables.')
}

const authCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 1000,
}

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const {
  full_name,
  email,
  password,
  become_contributor,
} = req.body

    if (!full_name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and password are required.',
      })
    }

    if (
      typeof full_name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid registration data.',
      })
    }

    if (password.length < 12) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 12 characters long.',
      })
    }

    const normalizedEmail = email.trim().toLowerCase()

    const existingUser = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [normalizedEmail]
    )

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      })
    }

    const passwordHash = await bcrypt.hash(password, 12)

    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role)
 VALUES ($1, $2, $3, $4)
 RETURNING id, full_name, email, role, account_status`,
[
  full_name.trim(),
  normalizedEmail,
  passwordHash,
  'contributor',
]
    )

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user: result.rows[0],
    })
  } catch (error) {
    console.error('Registration error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to create account.',
    })
  }
})

// LOGIN
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const {
      email,
      password,
      become_contributor,
    } = req.body

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      })
    }

    const normalizedEmail = email.trim().toLowerCase()

    const result = await pool.query(
      `SELECT id, full_name, email, password_hash, role, account_status
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    )

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      })
    }

    const user = result.rows[0]

    console.log('CONTRIBUTOR DEBUG:', {
  become_contributor,
  currentRole: user.role,
  userId: user.id,
})

    if (user.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'This account is not active.',
      })
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    )

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      })
    }

        // Upgrade public users who explicitly entered
    // through the Be a Contributor pathway.
    if (become_contributor === true && user.role === 'public') {
      const upgradeResult = await pool.query(
        `UPDATE users
         SET role = 'contributor',
             updated_at = NOW()
         WHERE id = $1
           AND role = 'public'
           AND account_status = 'active'
         RETURNING role`,
        [user.id]
      )

      if (upgradeResult.rows.length > 0) {
        user.role = upgradeResult.rows[0].role
      }
    }

    const token = jwt.sign(
      { userId: user.id },
      JWT_SECRET,
      { expiresIn: '1h' }
    )

    res.cookie('auth_token', token, authCookieOptions)

    return res.json({
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    console.error('Login error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to log in.',
    })
  }
})
// GOOGLE LOGIN
router.post('/google', loginLimiter, async (req, res) => {
  try {
    const {
      credential,
      become_contributor,
    } = req.body

    if (typeof credential !== 'string' || !credential) {
      return res.status(400).json({
        success: false,
        message: 'Google credential is required.',
      })
    }

    const clientId = process.env.GOOGLE_CLIENT_ID

    if (!clientId) {
      throw new Error('GOOGLE_CLIENT_ID is missing.')
    }

    const googleClient = new OAuth2Client(clientId)

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: clientId,
    })

    const payload = ticket.getPayload()

    if (
      !payload ||
      !payload.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or unverified Google account.',
      })
    }

    const googleSub = payload.sub
    const email = payload.email.trim().toLowerCase()
    const fullName = payload.name || email.split('@')[0]

    // Check whether this Google account already exists.
    let result = await pool.query(
      `SELECT id, full_name, email, role, account_status
       FROM users
       WHERE google_sub = $1`,
      [googleSub]
    )

    let user = result.rows[0]

    if (!user) {
      // Check whether the email belongs to an existing account.
      const existingEmail = await pool.query(
        'SELECT id, google_sub FROM users WHERE email = $1',
        [email]
      )

      if (existingEmail.rows.length > 0) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Sign in using your existing method before linking Google.',
        })
      }

      // Generate an unusable random password hash for Google-only accounts.
      const randomPassword = randomBytes(32).toString('hex')
      const passwordHash = await bcrypt.hash(randomPassword, 12)

      result = await pool.query(
        `INSERT INTO users (
          full_name,
          email,
          password_hash,
          google_sub,
          role
        )
        VALUES ($1, $2, $3, $4, 'public')
        RETURNING id, full_name, email, role, account_status`,
        [fullName, email, passwordHash, googleSub]
      )

      user = result.rows[0]
    }

    if (user.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'This account is not active.',
      })
    }

        // Upgrade public users who explicitly entered
    // through the Be a Contributor pathway.
    if (become_contributor === true && user.role === 'public') {
      const upgradeResult = await pool.query(
        `UPDATE users
         SET role = 'contributor',
             updated_at = NOW()
         WHERE id = $1
           AND role = 'public'
           AND account_status = 'active'
         RETURNING role`,
        [user.id]
      )

      if (upgradeResult.rows.length > 0) {
        user.role = upgradeResult.rows[0].role
      }
    }

    const token = jwt.sign(
      { userId: user.id },
      JWT_SECRET,
      { expiresIn: '1h' }
    )

    res.cookie('auth_token', token, authCookieOptions)

    return res.json({
      success: true,
      message: 'Google login successful.',
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    console.error('Google login error:', error)

    return res.status(401).json({
      success: false,
      message: 'Google authentication failed.',
    })
  }
})

router.get('/me', async (req, res) => {
  try {
    const token = req.cookies?.auth_token

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authenticated.',
      })
    }

    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId: number
    }

    const result = await pool.query(
`SELECT id, full_name, email, role, account_status,
        assigned_region_code
 FROM users
 WHERE id = $1`,
      [decoded.userId]
    )

    if (result.rows.length === 0 || result.rows[0].account_status !== 'active') {
      return res.status(401).json({
        success: false,
        message: 'Invalid account session.',
      })
    }

    const user = result.rows[0]

    return res.json({
      success: true,
user: {
  id: user.id,
  full_name: user.full_name,
  email: user.email,
  role: user.role,
  assigned_region_code: user.assigned_region_code,
},
    })
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired session.',
    })
  }
})

router.post('/logout', (_req, res) => {
  res.clearCookie('auth_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })

  return res.json({
    success: true,
    message: 'Logged out successfully.',
  })
})

export default router
