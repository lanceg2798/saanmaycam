
import express from 'express'
import multer from 'multer'
import { randomUUID } from 'crypto'
import path from 'path'
import { readFile, readdir } from 'node:fs/promises'
import { fileTypeFromBuffer } from 'file-type'
import { supabase, EVIDENCE_BUCKET } from '../supabase'
import { requireAuth, requireRole } from '../middleware'
import { pool } from '../db'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'

const router = express.Router()

const allowedOrganizationTypes = [
  'Government',
  'Barangay',
  'Private Establishment',
  'Community-managed',
]

const allowedFileTypes: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
}

const storage = multer.memoryStorage()

const evidenceUpload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 5,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedFileTypes[file.mimetype]) {
      return callback(
        new Error('Only JPG, PNG, and PDF files are allowed.')
      )
    }

    callback(null, true)
  },
})

async function deleteStoredEvidence(storageKeys: string[]) {
  if (storageKeys.length === 0) return

  const { error } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .remove(storageKeys)

  if (error) {
    console.error('Supabase evidence cleanup error:', error)
  }
}

function isValidOptionalString(
  value: unknown,
  maxLength: number
): value is string | null | undefined {
  return (
    value === undefined ||
    value === null ||
    (
      typeof value === 'string' &&
      value.trim().length <= maxLength
    )
  )
}

function isValidCoordinate(
  value: unknown,
  minimum: number,
  maximum: number
): boolean {
  if (value === undefined || value === null || value === '') {
    return true
  }

  const coordinate = Number(value)

  return (
    Number.isFinite(coordinate) &&
    coordinate >= minimum &&
    coordinate <= maximum
  )
}

const validateEvidenceFiles: express.RequestHandler = async (
  req,
  res,
  next
) => {
  const files = req.files as Express.Multer.File[] | undefined

  if (!files || files.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'At least one evidence file is required.',
    })
  }

  try {
    for (const file of files) {
      const detectedType = await fileTypeFromBuffer(file.buffer)

      if (
        !detectedType ||
        detectedType.mime !== file.mimetype ||
        !allowedFileTypes[detectedType.mime]
      ) {
        return res.status(400).json({
          success: false,
          message: 'An uploaded file has an invalid file format.',
        })
      }
    }

    next()
  } catch (error) {
    console.error('Evidence validation error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to validate uploaded evidence.',
    })
  }
}

const normalizePSGC = (value: unknown): string => {
  return String(value ?? '')
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
}

let municipalityFeaturesCache: Promise<any[]> | null = null

async function getBarangayFeatures(cityCode: string): Promise<any[]> {
  if (!municipalityFeaturesCache) {
    municipalityFeaturesCache = (async () => {
      const directory = path.resolve(
        process.cwd(),
        'src',
        'data',
        'municities',
        'lowres'
      )

      const files = await readdir(directory)

      const jsonFiles = files.filter(file => file.endsWith('.json'))

      const featureGroups = await Promise.all(
        jsonFiles.map(async file => {
          const filePath = path.join(directory, file)
          const content = await readFile(filePath, 'utf8')
          const geoJSON = JSON.parse(content)

          return Array.isArray(geoJSON.features)
            ? geoJSON.features
            : []
        })
      )

      return featureGroups.flat()
    })()
  }

  const allFeatures = await municipalityFeaturesCache

  return allFeatures.filter(feature =>
    normalizePSGC(feature.properties?.adm3_psgc) ===
    normalizePSGC(cityCode)
  )
}

async function isApproximateLocationWithinBarangay({
  regionCode,
  provinceCode,
  cityMunicipalityCode,
  barangayCode,
  latitude,
  longitude,
}: {
  regionCode: string
  provinceCode: string
  cityMunicipalityCode: string
  barangayCode: string
  latitude: number
  longitude: number
}): Promise<boolean> {
  const cityFeatures = await getBarangayFeatures(cityMunicipalityCode)

  const barangayFeature = cityFeatures.find(feature => {
    const properties = feature.properties ?? {}

    return (
      normalizePSGC(properties.adm1_psgc) === normalizePSGC(regionCode) &&
      (
        !provinceCode ||
        normalizePSGC(properties.adm2_psgc) === normalizePSGC(provinceCode)
      ) &&
      normalizePSGC(properties.adm3_psgc) === normalizePSGC(cityMunicipalityCode) &&
      normalizePSGC(properties.adm4_psgc) === normalizePSGC(barangayCode)
    )
  })

  if (!barangayFeature?.geometry) {
    return false
  }

  return booleanPointInPolygon(
    [longitude, latitude],
    barangayFeature
  )
}

// Create a new contributor submission
router.post(
  '/',
  requireAuth,
  requireRole('contributor'),

  (req, res, next) => {
    evidenceUpload.array('evidence', 5)(req, res, error => {
      if (error) {
        return res.status(400).json({
          success: false,
          message: error instanceof multer.MulterError
            ? 'Upload failed. Each file must be 5 MB or smaller, with up to 5 files.'
            : error.message,
        })
      }

      next()
    })
  },

  validateEvidenceFiles,

  async (req, res) => {
    const files = req.files as Express.Multer.File[]

    const {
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
    } = req.body ?? {}

    const organizationName =
      typeof organization_name === 'string'
        ? organization_name.trim()
        : ''

    if (!organizationName || organizationName.length > 255) {
      return res.status(400).json({
        success: false,
        message: 'Organization name is required and must not exceed 255 characters.',
      })
    }

    if (
      typeof organization_type !== 'string' ||
      !allowedOrganizationTypes.includes(organization_type)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid organization type.',
      })
    }

    const optionalFields = [
      [region_code, 20],
      [province_code, 20],
      [city_municipality_code, 20],
      [sub_municipality_code, 20],
      [barangay_code, 20],
      [description, 5000],
      [public_email, 255],
      [public_phone, 50],
      [public_website, 2048],
      [public_address, 2000],
    ] as const

    if (
      optionalFields.some(
        ([value, maxLength]) =>
          !isValidOptionalString(value, maxLength)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'One or more fields contain invalid or excessive text.',
      })
    }

    if (
      public_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(public_email)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid public email address.',
      })
    }

    if (
      public_website &&
      !/^https?:\/\/.+/i.test(public_website)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Website must begin with http:// or https://.',
      })
    }

    if (
      !isValidCoordinate(approximate_latitude, -90, 90) ||
      !isValidCoordinate(approximate_longitude, -180, 180)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid approximate organization coordinates.',
      })
    }

    const hasLatitude =
      approximate_latitude !== undefined &&
      approximate_latitude !== null &&
      approximate_latitude !== ''

    const hasLongitude =
      approximate_longitude !== undefined &&
      approximate_longitude !== null &&
      approximate_longitude !== ''

    if (hasLatitude !== hasLongitude) {
      return res.status(400).json({
        success: false,
        message: 'Both approximate coordinates must be provided together.',
      })
    }

    if (hasLatitude && hasLongitude) {
      try {
        const isInsideBarangay =
          await isApproximateLocationWithinBarangay({
            regionCode: String(region_code ?? ''),
            provinceCode: String(province_code ?? ''),
            cityMunicipalityCode: String(city_municipality_code ?? ''),
            barangayCode: String(barangay_code ?? ''),
            latitude: Number(approximate_latitude),
            longitude: Number(approximate_longitude),
          })

        if (!isInsideBarangay) {
          return res.status(400).json({
            success: false,
            message: 'The approximate location must be inside the selected barangay boundary.',
          })
        }
      } catch (error) {
        console.error('Barangay boundary validation error:', error)

        return res.status(500).json({
          success: false,
          message: 'Unable to validate the selected approximate location.',
        })
      }
    }

    const uploadedStorageKeys: string[] = []
    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      // Upload evidence files to private Supabase Storage.
      const uploadedEvidence: {
        file: Express.Multer.File
        storageKey: string
      }[] = []

      for (const file of files) {
        const detectedType = await fileTypeFromBuffer(file.buffer)

        if (
          !detectedType ||
          detectedType.mime !== file.mimetype ||
          !allowedFileTypes[detectedType.mime]
        ) {
          throw new Error('An uploaded file has an invalid file format.')
        }

        const storageKey =
          `${randomUUID()}${allowedFileTypes[detectedType.mime]}`

        const { error: uploadError } = await supabase.storage
          .from(EVIDENCE_BUCKET)
          .upload(storageKey, file.buffer, {
            contentType: detectedType.mime,
            upsert: false,
          })

        if (uploadError) {
          console.error('Supabase evidence upload error:', uploadError)
          throw new Error('Unable to upload evidence files.')
        }

        uploadedStorageKeys.push(storageKey)

        uploadedEvidence.push({
          file,
          storageKey,
        })
      }

      const submissionResult = await client.query(
        `INSERT INTO submissions (
          submitted_by,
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
          submission_status
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13, $14, $15,
          'pending'
        )
        RETURNING id, organization_name, organization_type,
                  submission_status, submitted_at`,
        [
          req.user!.id,
          organizationName,
          organization_type,
          region_code || null,
          province_code || null,
          city_municipality_code || null,
          sub_municipality_code || null,
          barangay_code || null,
          description?.trim() || null,
          public_email?.trim() || null,
          public_phone?.trim() || null,
          public_website?.trim() || null,
          public_address?.trim() || null,
          hasLatitude ? Number(approximate_latitude) : null,
          hasLongitude ? Number(approximate_longitude) : null,
        ]
      )

      const submission = submissionResult.rows[0]

      await client.query(
        `INSERT INTO submission_history (
          submission_id,
          actor_id,
          action,
          details
        )
        VALUES ($1, $2, $3, $4)`,
        [
          submission.id,
          req.user!.id,
          'SUBMITTED',
          'Submission created successfully and is pending review.',
        ]
      )

      for (const item of uploadedEvidence) {
        await client.query(
          `INSERT INTO submission_evidence (
            submission_id,
            uploaded_by,
            storage_key,
            original_filename,
            mime_type,
            file_size_bytes
          )
          VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            submission.id,
            req.user!.id,
            item.storageKey,
            item.file.originalname.slice(0, 255),
            item.file.mimetype,
            item.file.size,
          ]
        )
      }

      await client.query(
        `INSERT INTO admin_activity_logs (
          admin_id,
          action_type,
          target_user_id,
          description
        )
        VALUES ($1, $2, NULL, $3)`,
        [
          req.user!.id,
          'SUBMISSION_CREATED',
          `Created submission #${submission.id}: ${organizationName}.`,
        ]
      )

      await client.query('COMMIT')

      return res.status(201).json({
        success: true,
        message: 'Organization submitted successfully for review.',
        submission,
      })
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('Submission rollback error:', rollbackError)
      }

      await deleteStoredEvidence(uploadedStorageKeys)

      console.error('Create submission error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to create organization submission.',
      })
    } finally {
      client.release()
    }
  }
)

// Get timeline history of a contributor's submission
router.get(
  '/:id/history',
  requireAuth,
  requireRole('contributor'),
  async (req, res) => {
    const submissionId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    if (!/^[1-9]\d*$/.test(submissionId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid submission ID.',
      })
    }

    try {
      const result = await pool.query(
        `SELECT
          h.id,
          h.action,
          h.details,
          h.created_at,
          u.full_name AS actor_name
        FROM submission_history h
        INNER JOIN submissions s
          ON h.submission_id = s.id
        LEFT JOIN users u
          ON h.actor_id = u.id
        WHERE h.submission_id = $1
          AND s.submitted_by = $2
        ORDER BY h.created_at ASC`,
        [submissionId, req.user!.id]
      )

      return res.json({
        success: true,
        history: result.rows,
      })
    } catch (error) {
      console.error('Fetch submission history error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve submission history.',
      })
    }
  }
)

// Get submissions belonging to the logged-in contributor
router.get(
  '/mine',
  requireAuth,
  requireRole('contributor'),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
          s.id,
          s.organization_name,
          s.organization_type,
          s.submission_status,
          s.reviewer_notes,
          s.submitted_at,
          s.reviewed_at,
          COUNT(e.id)::INTEGER AS evidence_count
        FROM submissions s
        LEFT JOIN submission_evidence e
          ON e.submission_id = s.id
        WHERE s.submitted_by = $1
        GROUP BY s.id
        ORDER BY s.submitted_at DESC`,
        [req.user!.id]
      )

      return res.json({
        success: true,
        submissions: result.rows,
      })
    } catch (error) {
      console.error('Fetch contributor submissions error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve your submissions.',
      })
    }
  }
)

// Secure evidence download - Supabase Storage only
router.get(
  '/:id/evidence/:evidenceId',
  requireAuth,
  requireRole(
    'contributor',
    'verifier',
    'regional_admin',
    'super_admin'
  ),
  async (req, res) => {
    const submissionId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    const evidenceId = Array.isArray(req.params.evidenceId)
      ? req.params.evidenceId[0]
      : req.params.evidenceId

    if (
      !/^[1-9]\d*$/.test(submissionId) ||
      !/^[1-9]\d*$/.test(evidenceId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid submission or evidence ID.',
      })
    }

    try {
      const result = await pool.query(
        `SELECT
          e.id,
          e.storage_key,
          e.original_filename,
          e.mime_type,
          s.submitted_by,
          s.region_code
        FROM submission_evidence e
        INNER JOIN submissions s
          ON e.submission_id = s.id
        WHERE e.id = $1
          AND s.id = $2`,
        [evidenceId, submissionId]
      )

      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Evidence not found.',
        })
      }

      const evidence = result.rows[0]
      const user = req.user!

      if (
        user.role === 'contributor' &&
        String(evidence.submitted_by) !== user.id
      ) {
        return res.status(404).json({
          success: false,
          message: 'Evidence not found.',
        })
      }

      if (
        user.role === 'regional_admin' &&
        (
          !user.assigned_region_code ||
          evidence.region_code !== user.assigned_region_code
        )
      ) {
        return res.status(404).json({
          success: false,
          message: 'Evidence not found.',
        })
      }

      const validStorageKey =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/i

      if (
        typeof evidence.storage_key !== 'string' ||
        !validStorageKey.test(evidence.storage_key) ||
        path.basename(evidence.storage_key) !== evidence.storage_key
      ) {
        console.error('Invalid evidence storage key:', evidence.id)

        return res.status(500).json({
          success: false,
          message: 'Evidence file is unavailable.',
        })
      }

      if (!Object.keys(allowedFileTypes).includes(evidence.mime_type)) {
        return res.status(500).json({
          success: false,
          message: 'Unsupported evidence file type.',
        })
      }

      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Type', evidence.mime_type)

      // Retrieve evidence exclusively from private Supabase Storage.
      const { data, error } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .download(evidence.storage_key)

      if (error || !data) {
        console.error(
          'Supabase evidence download error:',
          evidence.id,
          error
        )

        return res.status(404).json({
          success: false,
          message: 'Evidence file is unavailable.',
        })
      }

      const buffer = Buffer.from(await data.arrayBuffer())

      res.attachment(evidence.original_filename)

      return res.status(200).send(buffer)
    } catch (error) {
      console.error('Evidence access error:', error)

      return res.status(500).json({
        success: false,
        message: 'Unable to retrieve evidence.',
      })
    }
  }
)

// Get submissions available for review
router.get(
  '/',
  requireAuth,
  requireRole('verifier', 'regional_admin', 'super_admin'),
  async (req, res) => {
    try {
      const user = req.user!

      if (
        user.role === 'regional_admin' &&
        !user.assigned_region_code
      ) {
        return res.status(403).json({
          success: false,
          message: 'No region has been assigned to this account.',
        })
      }

      let query = `
        SELECT
          s.id,
          s.submitted_by,
          s.organization_name,
          s.organization_type,
          s.region_code,
          s.province_code,
          s.city_municipality_code,
          s.sub_municipality_code,
          s.barangay_code,
          s.description,
          s.public_email,
          s.public_phone,
          s.public_website,
          s.public_address,
          s.approximate_latitude,
          s.approximate_longitude,
          s.submission_status,
          s.reviewer_id,
          s.reviewer_notes,
          s.submitted_at,
          s.reviewed_at,
          submitter.full_name AS submitted_by_name,
          reviewer.full_name AS reviewer_name
        FROM submissions s
        LEFT JOIN users submitter
          ON s.submitted_by = submitter.id
        LEFT JOIN users reviewer
          ON s.reviewer_id = reviewer.id
      `

      const values: string[] = []

      if (user.role === 'regional_admin') {
        query += ` WHERE s.region_code = $1 `
        values.push(user.assigned_region_code!)
      }

      query += ` ORDER BY s.submitted_at DESC `

      const result = await pool.query(query, values)

      const evidenceResult = await pool.query(
        `SELECT
          id,
          submission_id,
          original_filename,
          mime_type,
          file_size_bytes,
          created_at
         FROM submission_evidence
         WHERE submission_id = ANY($1::bigint[])
         ORDER BY created_at ASC`,
        [result.rows.map(submission => submission.id)]
      )

      const evidenceBySubmission = new Map<number, {
        id: number
        original_filename: string
        mime_type: string
        file_size_bytes: number
        created_at: string
      }[]>()

      for (const evidence of evidenceResult.rows) {
        const submissionId = Number(evidence.submission_id)

        const existing =
          evidenceBySubmission.get(submissionId) || []

        existing.push({
          id: Number(evidence.id),
          original_filename: evidence.original_filename,
          mime_type: evidence.mime_type,
          file_size_bytes: Number(evidence.file_size_bytes),
          created_at: evidence.created_at,
        })

        evidenceBySubmission.set(submissionId, existing)
      }

      const submissionsWithEvidence = result.rows.map(submission => ({
        ...submission,
        evidence:
          evidenceBySubmission.get(Number(submission.id)) || [],
      }))

      return res.json({
        success: true,
        submissions: submissionsWithEvidence,
      })
    } catch (error) {
      console.error('Fetch submissions error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve submissions.',
      })
    }
  }
)

// Review a submission
router.patch(
  '/:id/review',
  requireAuth,
  requireRole('verifier', 'regional_admin', 'super_admin'),
  async (req, res) => {
    const submissionId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    const { decision, reviewer_notes } = req.body ?? {}

    const allowedDecisions = [
      'approved',
      'rejected',
      'returned_for_revision',
    ]

    if (!/^[1-9]\d*$/.test(submissionId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid submission ID.',
      })
    }

    if (
      typeof decision !== 'string' ||
      !allowedDecisions.includes(decision)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid review decision.',
      })
    }

    if (
      reviewer_notes !== undefined &&
      reviewer_notes !== null &&
      (
        typeof reviewer_notes !== 'string' ||
        reviewer_notes.length > 5000
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'Reviewer notes must not exceed 5000 characters.',
      })
    }

    const user = req.user!
    const client = await pool.connect()

    try {
      await client.query('BEGIN')

      let scopeCondition = ''

      const values: (string | number)[] = [
        decision,
        reviewer_notes?.trim() || null,
        user.id,
        submissionId,
      ]

      if (user.role === 'regional_admin') {
        if (!user.assigned_region_code) {
          await client.query('ROLLBACK')

          return res.status(403).json({
            success: false,
            message: 'No region has been assigned to this account.',
          })
        }

        scopeCondition = 'AND region_code = $5'
        values.push(user.assigned_region_code)
      }

      const result = await client.query(
        `UPDATE submissions
         SET
           submission_status = $1,
           reviewer_notes = $2,
           reviewer_id = $3,
           reviewed_at = NOW()
         WHERE id = $4
           AND submission_status = 'pending'
           ${scopeCondition}
         RETURNING *`,
        values
      )

      if (result.rows.length === 0) {
        await client.query('ROLLBACK')

        return res.status(404).json({
          success: false,
          message: 'Pending submission not found or outside your authorized region.',
        })
      }

      const approvedSubmission = result.rows[0]

      await client.query(
        `INSERT INTO submission_history (
          submission_id,
          actor_id,
          action,
          details
        )
        VALUES ($1, $2, $3, $4)`,
        [
          approvedSubmission.id,
          user.id,
          decision.toUpperCase(),
          reviewer_notes?.trim() ||
            `Submission ${decision.replace(/_/g, ' ')}.`,
        ]
      )

      const notificationTitles: Record<string, string> = {
        approved: 'Submission Approved',
        rejected: 'Submission Rejected',
        returned_for_revision: 'Revision Required',
      }

      const notificationMessages: Record<string, string> = {
        approved: `Your submission "${approvedSubmission.organization_name}" has been approved.`,
        rejected: `Your submission "${approvedSubmission.organization_name}" has been rejected.`,
        returned_for_revision: `Your submission "${approvedSubmission.organization_name}" has been returned for revision.`,
      }

      await client.query(
        `INSERT INTO notifications (
          user_id,
          submission_id,
          type,
          title,
          message
        )
        VALUES ($1, $2, $3, $4, $5)`,
        [
          approvedSubmission.submitted_by,
          approvedSubmission.id,
          decision.toUpperCase(),
          notificationTitles[decision],
          notificationMessages[decision],
        ]
      )

      if (decision === 'approved') {
        await client.query(
          `INSERT INTO organizations (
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
            verification_status,
            is_published,
            approximate_latitude,
            approximate_longitude
          )
          VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11, $12,
            'verified', FALSE, $13, $14
          )`,
          [
            approvedSubmission.organization_name,
            approvedSubmission.organization_type,
            approvedSubmission.region_code,
            approvedSubmission.province_code,
            approvedSubmission.city_municipality_code,
            approvedSubmission.sub_municipality_code,
            approvedSubmission.barangay_code,
            approvedSubmission.description,
            approvedSubmission.public_email,
            approvedSubmission.public_phone,
            approvedSubmission.public_website,
            approvedSubmission.public_address,
            approvedSubmission.approximate_latitude,
            approvedSubmission.approximate_longitude,
          ]
        )
      }

      await client.query(
        `INSERT INTO admin_activity_logs
          (admin_id, action_type, target_user_id, description)
         VALUES ($1, $2, $3, $4)`,
        [
          user.id,
          'SUBMISSION_REVIEWED',
          result.rows[0].submitted_by,
          `Reviewed submission #${submissionId}: ${decision}.`,
        ]
      )

      await client.query('COMMIT')

      return res.json({
        success: true,
        message: 'Submission reviewed successfully.',
        submission: result.rows[0],
      })
    } catch (error) {
      await client.query('ROLLBACK')

      console.error('Review submission error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to review submission.',
      })
    } finally {
      client.release()
    }
  }
)

export default router
