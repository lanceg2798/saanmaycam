
import dotenv from 'dotenv'
import { randomBytes, timingSafeEqual } from 'crypto'
import path from 'node:path'

dotenv.config()

import express from 'express'
import { pool } from './db'
import authRouter from './auth'
import cookieParser from 'cookie-parser'
import adminRouter from './routes/admin'
import submissionsRouter from './routes/submissions'
import notificationsRouter from './routes/notifications'

const app = express()
const PORT = process.env.PORT || 3001

app.use(express.json())
app.use(cookieParser())

const csrfProtection = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next()
  }

  const cookieToken = req.cookies?.csrf_token
  const headerToken = req.headers['x-csrf-token']

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string'
  ) {
    return res.status(403).json({
      success: false,
      message: 'CSRF validation failed.',
    })
  }

  const cookieBuffer = Buffer.from(cookieToken)
  const headerBuffer = Buffer.from(headerToken)

  if (
    cookieBuffer.length !== headerBuffer.length ||
    !timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    return res.status(403).json({
      success: false,
      message: 'CSRF validation failed.',
    })
  }

  next()
}

app.get('/api/csrf', (_req, res) => {
  const csrfToken = randomBytes(32).toString('hex')

  res.cookie('csrf_token', csrfToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 1000,
  })

  return res.json({
    success: true,
    csrfToken,
  })
})

app.use('/api/auth', csrfProtection, authRouter)
app.use('/api/admin', csrfProtection, adminRouter)
app.use('/api/submissions', csrfProtection, submissionsRouter)
app.use('/api/notifications', csrfProtection, notificationsRouter)

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    message: 'SaanMayCam API is running!',
  })
})

app.get('/api/organizations', async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        organization_name,
        organization_type,
        region_code,
        province_code,
        city_municipality_code,
        sub_municipality_code,
        barangay_code,
        description,
        public_email,
        public_phone,
        public_website,
        public_address,
        approximate_latitude,
        approximate_longitude,
        verification_status
      FROM organizations
      WHERE is_published = TRUE
        AND verification_status = 'verified'
      ORDER BY organization_name ASC
    `)

    res.json({
      success: true,
      count: result.rowCount,
      organizations: result.rows,
    })
  } catch (error) {
    console.error('Organization retrieval failed:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve organizations.',
    })
  }
})

// Serve the built React frontend.
app.use(express.static(path.resolve('dist')))

// Send non-API page requests to the React application.
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) {
    return next()
  }

  res.sendFile(path.resolve('dist/index.html'), (error) => {
    if (error) next(error)
  })
})

app.listen(PORT, () => {
  console.log(`SaanMayCam server running on port ${PORT}`)
})
