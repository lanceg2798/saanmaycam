
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  History,
  RefreshCw,
  ShieldCheck,
  User,
  Building2,
} from 'lucide-react'

type ActivityLog = {
  id: number | string
  action_type: string
  description: string
  created_at: string
  admin_name: string | null
  target_user_name: string | null
  target_organization_name: string | null
}

type ActivityLogsProps = {
  onBack: () => void
}

export default function ActivityLogs({
  onBack,
}: ActivityLogsProps) {
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function fetchActivityLogs() {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(
        '/api/admin/activity-logs',
        {
          credentials: 'include',
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to load activity logs.'
        )
      }

      setLogs(data.logs)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchActivityLogs()
  }, [])

  function formatAction(action: string) {
    return action.replace(/_/g, ' ')
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  function formatTime(date: string) {
    return new Date(date).toLocaleTimeString('en-PH', {
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function getActionClass(action: string) {
    if (action.includes('DELETED') || action.includes('REJECTED')) {
      return 'activity-logs-badge activity-logs-badge-danger'
    }

    if (
      action.includes('APPROVED') ||
      action.includes('VERIFIED') ||
      action.includes('PUBLISHED')
    ) {
      return 'activity-logs-badge activity-logs-badge-success'
    }

    if (action.includes('SUSPENDED')) {
      return 'activity-logs-badge activity-logs-badge-warning'
    }

    return 'activity-logs-badge activity-logs-badge-neutral'
  }

  return (
    <div className="activity-logs">
      <div className="activity-logs-container">

        {/* Back Button */}
        <button
          onClick={onBack}
          className="activity-logs-back-button"
        >
          <ArrowLeft size={18} />
          <span>Back to Admin Dashboard</span>
        </button>

        {/* Page Header */}
        <div className="activity-logs-page-header">
          <div>
            <span className="activity-logs-eyebrow">
              ADMINISTRATION
            </span>

            <h1>Activity Logs</h1>

            <p>
              Monitor administrative actions and system activity.
            </p>
          </div>

          <div className="activity-logs-header-icon">
            <History size={30} />
          </div>
        </div>

        {/* Activity Summary */}
        <section className="activity-logs-summary">
          <div className="activity-logs-summary-icon">
            <ShieldCheck size={22} />
          </div>

          <div>
            <span>Total Recorded Activities</span>
            <strong>{logs.length}</strong>
          </div>
        </section>

        {/* Activity Logs Card */}
        <section className="activity-logs-card">

          <div className="activity-logs-card-header">
            <div>
              <h2>Recent Activities</h2>
              <p>
                Latest administrative activities recorded by the system.
              </p>
            </div>

            <button
              onClick={fetchActivityLogs}
              disabled={loading}
              className="activity-logs-refresh-button"
            >
              <RefreshCw
                size={16}
                className={loading ? 'activity-logs-spinning' : ''}
              />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="activity-logs-state">
              <RefreshCw
                size={25}
                className="activity-logs-spinning"
              />
              <p>Loading activity logs...</p>
            </div>
          ) : error ? (
            <div className="activity-logs-state activity-logs-error">
              <p>{error}</p>

              <button
                onClick={fetchActivityLogs}
                className="activity-logs-retry-button"
              >
                Try again
              </button>
            </div>
          ) : logs.length === 0 ? (
            <div className="activity-logs-state">
              <History size={30} />
              <p>No activity logs recorded yet.</p>
            </div>
          ) : (
            <div className="activity-logs-table-wrapper">
              <table className="activity-logs-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Description</th>
                    <th>Admin</th>
                    <th>Target</th>
                    <th>Date &amp; Time</th>
                  </tr>
                </thead>

                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>

                      <td>
                        <span className={getActionClass(log.action_type)}>
                          {formatAction(log.action_type)}
                        </span>
                      </td>

                      <td>
                        <p className="activity-logs-description">
                          {log.description}
                        </p>
                      </td>

                      <td>
                        <div className="activity-logs-person">
                          <div className="activity-logs-person-icon">
                            <ShieldCheck size={16} />
                          </div>

                          <span>
                            {log.admin_name || 'Deleted Admin'}
                          </span>
                        </div>
                      </td>

                      <td>
                        {log.target_organization_name ? (
                          <div className="activity-logs-person">
                            <div className="activity-logs-target-icon organization">
                              <Building2 size={16} />
                            </div>

                            <span>
                              {log.target_organization_name}
                            </span>
                          </div>
                        ) : (
                          <div className="activity-logs-person">
                            <div className="activity-logs-target-icon user">
                              <User size={16} />
                            </div>

                            <span>
                              {log.target_user_name || 'Deleted Account'}
                            </span>
                          </div>
                        )}
                      </td>

                      <td>
                        <div className="activity-logs-datetime">
                          <span>{formatDate(log.created_at)}</span>
                          <small>{formatTime(log.created_at)}</small>
                        </div>
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && !error && logs.length > 0 && (
            <div className="activity-logs-footer">
              Showing {logs.length} recent activity record(s).
            </div>
          )}

        </section>
      </div>
    </div>
  )
}
