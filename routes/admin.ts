
import express from 'express'
import { requireAuth, requireRole } from '../middleware'
import { pool } from '../db'
import { readFile } from 'node:fs/promises'

const router = express.Router()
async function logAdminActivity(
  adminId: string,
  actionType: string,
  targetUserId: string,
  description: string
) {
  await pool.query(
    `INSERT INTO admin_activity_logs
      (admin_id, action_type, target_user_id, description)
     VALUES ($1, $2, $3, $4)`,
    [adminId, actionType, targetUserId, description]
  )
}
console.log('ADMIN ROUTER LOADED')
// Super admin dashboard access
// Super admin dashboard statistics
router.get(
  '/dashboard',
  requireAuth,
  requireRole('super_admin'),
  async (_req, res) => {
    try {
      const [
        usersResult,
        organizationsResult,
        submissionsResult,
        verifiedResult,
      ] = await Promise.all([
        pool.query('SELECT COUNT(*) FROM users'),
        pool.query('SELECT COUNT(*) FROM organizations'),
        pool.query(
          "SELECT COUNT(*) FROM submissions WHERE submission_status = 'pending'"
        ),
        pool.query(
          "SELECT COUNT(*) FROM organizations WHERE verification_status = 'verified'"
        ),
      ])

      res.json({
        success: true,
        stats: {
          totalUsers: Number(usersResult.rows[0].count),
          totalOrganizations: Number(organizationsResult.rows[0].count),
          pendingSubmissions: Number(submissionsResult.rows[0].count),
          verifiedOrganizations: Number(verifiedResult.rows[0].count),
        },
      })
    } catch (error) {
      console.error('Dashboard statistics error:', error)
      res.status(500).json({
        success: false,
        message: 'Failed to load dashboard statistics.',
      })
    }
  }
)
// Get all registered users
router.get(
  '/users',
  requireAuth,
  requireRole('super_admin'),
  async (_req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          id,
          full_name,
          email,
          role,
          assigned_region_code,
          account_status,
          created_at
        FROM users
        ORDER BY created_at DESC
      `)

      res.json({
        success: true,
        users: result.rows,
      })
    } catch (error) {
      console.error('Fetch users error:', error)
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve users.',
      })
    }
  }
)

// Update a user's role

// Update a user's role and assigned region
router.patch(
  '/users/:id/role',
  requireAuth,
  requireRole('super_admin'),
  async (req, res) => {
    const userId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    const { role, assigned_region_code } = req.body ?? {}

    const allowedRoles = [
      'public',
      'contributor',
      'verifier',
      'regional_admin',
    ]

    if (!/^[1-9]\d*$/.test(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID.',
      })
    }

    if (
      typeof role !== 'string' ||
      !allowedRoles.includes(role)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or restricted role.',
      })
    }

    const requiresRegion = [
      'verifier',
      'regional_admin',
    ].includes(role)

    if (
      requiresRegion &&
      (
        typeof assigned_region_code !== 'string' ||
        !assigned_region_code.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'An assigned region is required for this role.',
      })
    }

    if (
      !requiresRegion &&
      assigned_region_code !== undefined &&
      assigned_region_code !== null &&
      assigned_region_code !== ''
    ) {
      return res.status(400).json({
        success: false,
        message: 'This role must not have an assigned region.',
      })
    }

    const regionCode = requiresRegion
      ? assigned_region_code.trim()
      : null

    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      if (requiresRegion) {
  const psgcData = JSON.parse(
    await readFile(
      new URL('../src/data/psgc-2026.json', import.meta.url),
      'utf8'
    )
  ) as {
    code: string
    level: string
  }[]

  const validRegion = psgcData.some(
    (item) =>
      item.level === 'region' &&
      item.code === regionCode
  )

  if (!validRegion) {
    await client.query('ROLLBACK')

    return res.status(400).json({
      success: false,
      message: 'Invalid region code.',
    })
  }
}

      const result = await client.query(
        `UPDATE users
         SET
           role = $1,
           assigned_region_code = $2,
           updated_at = NOW()
         WHERE id = $3
           AND role <> 'super_admin'
         RETURNING
           id,
           full_name,
           email,
           role,
           assigned_region_code,
           account_status`,
        [role, regionCode, userId]
      )

      if (result.rows.length === 0) {
        await client.query('ROLLBACK')

        return res.status(404).json({
          success: false,
          message: 'User not found or cannot modify a super admin.',
        })
      }

      const updatedUser = result.rows[0]

      await client.query(
        `INSERT INTO admin_activity_logs
          (admin_id, action_type, target_user_id, description)
         VALUES ($1, $2, $3, $4)`,
        [
          req.user!.id,
          'ROLE_UPDATED',
          String(updatedUser.id),
          `Changed ${updatedUser.full_name}'s role to ${updatedUser.role}${regionCode ? ` for region ${regionCode}` : ''}.`,
        ]
      )

      await client.query('COMMIT')

      return res.json({
        success: true,
        message: 'User role and region updated successfully.',
        user: updatedUser,
      })
    } catch (error) {
      await client.query('ROLLBACK')

      console.error('Update user role error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to update user role.',
      })
    } finally {
      client.release()
    }
  }
)


// Update a user's account status
router.patch(
  '/users/:id/status',
  requireAuth,
  requireRole('super_admin'),
  async (req, res) => {
    try {
      const userId = req.params.id
      const { account_status } = req.body

      const allowedStatuses = ['active', 'suspended']

      if (!allowedStatuses.includes(account_status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid account status.',
        })
      }

      const result = await pool.query(
        `UPDATE users
         SET account_status = $1, updated_at = NOW()
         WHERE id = $2
         AND role <> 'super_admin'
         RETURNING id, full_name, email, role, account_status`,
        [account_status, userId]
      )

      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'User not found or cannot modify a super admin.',
        })
      }

      await logAdminActivity(
  req.user!.id,
  'ACCOUNT_STATUS_UPDATED',
  String(result.rows[0].id),
  `Changed ${result.rows[0].full_name}'s account status to ${result.rows[0].account_status}.`
)

      res.json({
        success: true,
        message: 'Account status updated successfully.',
        user: result.rows[0],
      })
    } catch (error) {
      console.error('Update account status error:', error)
      res.status(500).json({
        success: false,
        message: 'Failed to update account status.',
      })
    }
  }
)

// Get admin activity logs
router.get(
  '/activity-logs',
  requireAuth,
  requireRole('super_admin'),
  async (_req, res) => {
    try {
      const result = await pool.query(`
  SELECT
    logs.id,
    logs.action_type,
    logs.description,
    logs.created_at,
    admin.full_name AS admin_name,
    target.full_name AS target_user_name,
CASE
  WHEN logs.action_type IN (
  'ORGANIZATION_UPDATED',
  'ORGANIZATION_VERIFICATION_UPDATED',
  'ORGANIZATION_PUBLICATION_UPDATED'
)
  THEN organizations.organization_name
  ELSE NULL
END AS target_organization_name
  FROM admin_activity_logs logs
  LEFT JOIN users admin
    ON logs.admin_id = admin.id
  LEFT JOIN users target
    ON logs.target_user_id = target.id
  LEFT JOIN organizations
ON logs.action_type IN (
  'ORGANIZATION_UPDATED',
  'ORGANIZATION_VERIFICATION_UPDATED',
  'ORGANIZATION_PUBLICATION_UPDATED'
)
AND logs.description LIKE 'Updated organization #%'
    AND organizations.id = (
      substring(logs.description FROM 'Updated organization #([0-9]+)')::INTEGER
    )
  ORDER BY logs.created_at DESC
  LIMIT 100
`)

      res.json({
        success: true,
        logs: result.rows,
      })
    } catch (error) {
      console.error('Fetch activity logs error:', error)

      res.status(500).json({
        success: false,
        message: 'Failed to retrieve activity logs.',
      })
    }
  }
)


// Get organizations within permitted scope
router.get(
  '/organizations',
  requireAuth,
  requireRole('regional_admin', 'super_admin'),
  async (req, res) => {
    try {
      const isRegionalAdmin = req.user!.role === 'regional_admin'

      if (isRegionalAdmin && !req.user!.assigned_region_code) {
        return res.status(403).json({
          success: false,
          message: 'No assigned region.',
        })
      }

      const result = await pool.query(
        `SELECT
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
          verification_status,
          is_published,
          created_at,
          updated_at
        FROM organizations
        ${isRegionalAdmin ? 'WHERE region_code = $1' : ''}
        ORDER BY created_at DESC`,
        isRegionalAdmin
          ? [req.user!.assigned_region_code]
          : []
      )

      return res.json({
        success: true,
        organizations: result.rows,
      })
    } catch (error) {
      console.error('Fetch organizations error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve organizations.',
      })
    }
  }
)


// Update registered organization details
router.patch(
  '/organizations/:id',
  requireAuth,
  requireRole('super_admin'),
  async (req, res) => {
    const organizationId = Array.isArray(req.params.id)
  ? req.params.id[0]
  : req.params.id

    const {
      organization_name,
      organization_type,
      description,
      public_email,
      public_phone,
      public_website,
      public_address,
    } = req.body ?? {}

    // Validate organization ID
    if (!/^[1-9]\d*$/.test(organizationId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid organization ID.',
      })
    }

    // Validate required fields
    if (
      typeof organization_name !== 'string' ||
      !organization_name.trim() ||
      organization_name.trim().length > 255 ||
      typeof organization_type !== 'string' ||
      !organization_type.trim() ||
      organization_type.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: 'Organization name and type are required.',
      })
    }

    // Validate optional text fields
    const optionalFields = [
      { value: description, max: 5000 },
      { value: public_email, max: 254 },
      { value: public_phone, max: 50 },
      { value: public_website, max: 2048 },
      { value: public_address, max: 500 },
    ]

    const invalidOptionalField = optionalFields.some(
      ({ value, max }) =>
        value !== null &&
        value !== undefined &&
        (typeof value !== 'string' || value.length > max)
    )

    if (invalidOptionalField) {
      return res.status(400).json({
        success: false,
        message: 'One or more organization fields are invalid.',
      })
    }

    const email = public_email?.trim() || null
    const website = public_website?.trim() || null

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid public email address.',
      })
    }

    if (website) {
      try {
        const parsedWebsite = new URL(website)

        if (
          parsedWebsite.protocol !== 'http:' &&
          parsedWebsite.protocol !== 'https:'
        ) {
          throw new Error('Invalid protocol')
        }
      } catch {
        return res.status(400).json({
          success: false,
          message: 'Invalid website URL.',
        })
      }
    }

    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      const result = await client.query(
        `UPDATE organizations
         SET
           organization_name = $1,
           organization_type = $2,
           description = $3,
           public_email = $4,
           public_phone = $5,
           public_website = $6,
           public_address = $7,
           updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [
          organization_name.trim(),
          organization_type.trim(),
          description?.trim() || null,
          email,
          public_phone?.trim() || null,
          website,
          public_address?.trim() || null,
          organizationId,
        ]
      )

      if (result.rows.length === 0) {
        await client.query('ROLLBACK')

        return res.status(404).json({
          success: false,
          message: 'Organization not found.',
        })
      }

      // Log organization update.
      // target_user_id is NULL because this target is an organization,
      // not a user.
      await client.query(
        `INSERT INTO admin_activity_logs
          (admin_id, action_type, target_user_id, description)
         VALUES ($1, $2, NULL, $3)`,
        [
          req.user!.id,
          'ORGANIZATION_UPDATED',
          `Updated organization #${organizationId}: ${result.rows[0].organization_name}.`,
        ]
      )

      await client.query('COMMIT')

      res.json({
        success: true,
        message: 'Organization updated successfully.',
        organization: result.rows[0],
      })
    } catch (error) {
      await client.query('ROLLBACK')

      console.error('Update organization error:', error)

      res.status(500).json({
        success: false,
        message: 'Failed to update organization.',
      })
    } finally {
      client.release()
    }
  }
)


// Update organization verification status
router.patch(
  '/organizations/:id/verification',
  requireAuth,
  requireRole('regional_admin', 'super_admin'),
  async (req, res) => {
    const organizationId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    const { verification_status } = req.body ?? {}

    const allowedStatuses = [
      'unverified',
      'pending',
      'verified',
      'rejected',
    ]

    if (!/^[1-9]\d*$/.test(organizationId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid organization ID.',
      })
    }

    if (
      typeof verification_status !== 'string' ||
      !allowedStatuses.includes(verification_status)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification status.',
      })
    }

    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      const isRegionalAdmin = req.user!.role === 'regional_admin'

      if (isRegionalAdmin && !req.user!.assigned_region_code) {
        await client.query('ROLLBACK')
        return res.status(403).json({
          success: false,
          message: 'No assigned region.',
        })
      }

const result = await client.query(
  `UPDATE organizations
   SET
     verification_status = $1,
     is_published = CASE
       WHEN $2 = TRUE THEN is_published
       ELSE FALSE
     END,
     updated_at = NOW()
   WHERE id = $3
   ${isRegionalAdmin ? 'AND region_code = $4' : ''}
   RETURNING id, organization_name, verification_status, is_published`,
  isRegionalAdmin
    ? [
        verification_status,
        verification_status === 'verified',
        organizationId,
        req.user!.assigned_region_code,
      ]
    : [
        verification_status,
        verification_status === 'verified',
        organizationId,
      ]
)

      if (result.rows.length === 0) {
        await client.query('ROLLBACK')
        return res.status(404).json({
          success: false,
          message: 'Organization not found.',
        })
      }

      const organization = result.rows[0]

      await client.query(
        `INSERT INTO admin_activity_logs
          (admin_id, action_type, target_user_id, description)
         VALUES ($1, $2, NULL, $3)`,
        [
          req.user!.id,
          'ORGANIZATION_VERIFICATION_UPDATED',
          `Updated organization #${organizationId} verification status to ${verification_status}.`,
        ]
      )

      await client.query('COMMIT')

      return res.json({
        success: true,
        message: 'Organization verification status updated successfully.',
        organization,
      })
    } catch (error) {
      await client.query('ROLLBACK')
      console.error('Update organization verification error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to update organization verification status.',
      })
    } finally {
      client.release()
    }
  }
)

// Update organization publication status
router.patch(
  '/organizations/:id/publication',
  requireAuth,
  requireRole('regional_admin', 'super_admin'),
  async (req, res) => {
    const organizationId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    const { is_published } = req.body ?? {}

    if (!/^[1-9]\d*$/.test(organizationId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid organization ID.',
      })
    }

    if (typeof is_published !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'Invalid publication status.',
      })
    }

    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      const isRegionalAdmin = req.user!.role === 'regional_admin'

      if (isRegionalAdmin && !req.user!.assigned_region_code) {
        await client.query('ROLLBACK')
        return res.status(403).json({
          success: false,
          message: 'No assigned region.',
        })
      }

      const existing = await client.query(
        `SELECT id, verification_status
         FROM organizations
         WHERE id = $1
         ${isRegionalAdmin ? 'AND region_code = $2' : ''}
         FOR UPDATE`,
        isRegionalAdmin
          ? [organizationId, req.user!.assigned_region_code]
          : [organizationId]
      )

      if (existing.rows.length === 0) {
        await client.query('ROLLBACK')
        return res.status(404).json({
          success: false,
          message: 'Organization not found.',
        })
      }

      if (
        is_published &&
        existing.rows[0].verification_status !== 'verified'
      ) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          success: false,
          message: 'Only verified organizations can be published.',
        })
      }

const result = await client.query(
  `UPDATE organizations
   SET is_published = $1, updated_at = NOW()
   WHERE id = $2
   ${isRegionalAdmin ? 'AND region_code = $3' : ''}
   RETURNING id, organization_name, verification_status, is_published`,
  isRegionalAdmin
    ? [is_published, organizationId, req.user!.assigned_region_code]
    : [is_published, organizationId]
)

            if (result.rows.length === 0) {
        await client.query('ROLLBACK')
        return res.status(404).json({
          success: false,
          message: 'Organization not found.',
        })
      }

      await client.query(
        `INSERT INTO admin_activity_logs
          (admin_id, action_type, target_user_id, description)
         VALUES ($1, $2, NULL, $3)`,
        [
          req.user!.id,
          'ORGANIZATION_PUBLICATION_UPDATED',
          `Updated organization #${organizationId} publication status to ${is_published ? 'published' : 'unpublished'}.`,
        ]
      )

      await client.query('COMMIT')

      return res.json({
        success: true,
        message: 'Organization publication status updated successfully.',
        organization: result.rows[0],
      })
    } catch (error) {
      await client.query('ROLLBACK')
      console.error('Update organization publication error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to update organization publication status.',
      })
    } finally {
      client.release()
    }
  }
)

export default router
