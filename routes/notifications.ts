
import express from 'express'
import { requireAuth, requireRole } from '../middleware'
import { pool } from '../db'

const router = express.Router()

// Get notifications for the logged-in contributor
router.get(
  '/',
  requireAuth,
  requireRole('contributor'),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
          id,
          submission_id,
          type,
          title,
          message,
          is_read,
          created_at
        FROM notifications
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
        [req.user!.id]
      )

      const unreadResult = await pool.query(
        `SELECT COUNT(*)::int AS unread_count
         FROM notifications
         WHERE user_id = $1
           AND is_read = FALSE`,
        [req.user!.id]
      )

      return res.json({
        success: true,
        notifications: result.rows,
        unread_count: unreadResult.rows[0].unread_count,
      })
    } catch (error) {
      console.error('Fetch notifications error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve notifications.',
      })
    }
  }
)


// Mark a notification as read
router.patch(
  '/:id/read',
  requireAuth,
  requireRole('contributor'),
  async (req, res) => {
    const notificationId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id

    if (!/^[1-9]\d*$/.test(notificationId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.',
      })
    }

    try {
      const result = await pool.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE id = $1
           AND user_id = $2
         RETURNING id, is_read`,
        [notificationId, req.user!.id]
      )

      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Notification not found.',
        })
      }

      return res.json({
        success: true,
        message: 'Notification marked as read.',
        notification: result.rows[0],
      })
    } catch (error) {
      console.error('Mark notification as read error:', error)

      return res.status(500).json({
        success: false,
        message: 'Failed to update notification.',
      })
    }
  }
)


export default router
