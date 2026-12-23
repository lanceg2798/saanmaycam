
import express from 'express'
import jwt from 'jsonwebtoken'
import { pool } from './db'

const JWT_SECRET = process.env.JWT_SECRET

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is missing from environment variables.')
}

export type UserRole =
  | 'public'
  | 'contributor'
  | 'verifier'
  | 'regional_admin'
  | 'super_admin'

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string
        full_name: string
        email: string
        role: UserRole
assigned_region_code: string | null
      }
    }
  }
}

// AUTHENTICATION
export const requireAuth = async (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => {
  try {
    const token = req.cookies?.auth_token

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      })
    }

    const decoded = jwt.verify(token, JWT_SECRET)

    if (
      typeof decoded !== 'object' ||
      !decoded ||
      !decoded.userId
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token.',
      })
    }

    const result = await pool.query(
      `SELECT
    id,
    full_name,
    email,
    role,
    account_status,
    assigned_region_code
 FROM users
 WHERE id = $1`,
      [decoded.userId]
    )

    if (
      result.rows.length === 0 ||
      result.rows[0].account_status !== 'active'
    ) {
      return res.status(401).json({
        success: false,
        message: 'Account is not active or does not exist.',
      })
    }

    const user = result.rows[0]

req.user = {
  id: String(user.id),
  full_name: user.full_name,
  email: user.email,
  role: user.role as UserRole,
  assigned_region_code: user.assigned_region_code,
}

    next()
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired session.',
    })
  }
}

// AUTHORIZATION
export const requireRole = (...allowedRoles: UserRole[]) => {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      })
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to access this resource.',
      })
    }

    next()
  }
}
