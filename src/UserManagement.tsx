
import { useEffect, useState } from 'react'
import psgcData from './data/psgc-2026.json'
import {
  Eye,
  Users,
  ArrowLeft,
  ShieldCheck,
  Search,
  RefreshCw,
  CalendarDays,
  UserRound,
  UserCheck,
  UserX,
  Lock,
} from 'lucide-react'

type PSGCRegion = {
  code: string
  name: string
  level: string
}

const regions = (psgcData as PSGCRegion[]).filter(
  (item) => item.level === 'region'
)

type ManagedUser = {
  id: string
  full_name: string
  email: string
  role: string
  assigned_region_code: string | null
  account_status: string
  created_at: string
}

type UserManagementProps = {
  onBack: () => void
}

async function getCsrfToken(): Promise<string> {
  const response = await fetch(
    '/api/csrf',
    {
      method: 'GET',
      credentials: 'include',
    }
  )

  const result = await response.json()

  if (!response.ok || !result.success || !result.csrfToken) {
    throw new Error('Unable to obtain CSRF token.')
  }

  return result.csrfToken
}

export default function UserManagement({
  onBack,
}: UserManagementProps) {
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedRoles, setSelectedRoles] = useState<
  Record<string, string>
>({})

const [selectedRegions, setSelectedRegions] = useState<
  Record<string, string>
>({})

  async function fetchUsers() {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(
        '/api/admin/users',
        {
          credentials: 'include',
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to load users.')
      }

      setUsers(data.users)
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

async function updateUserRole(
  userId: string,
  newRole: string,
  regionCode: string | null
) {
  try {
    const csrfToken = await getCsrfToken()

    const response = await fetch(
      `/api/admin/users/${userId}/role`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
body: JSON.stringify({
  role: newRole,
  assigned_region_code: regionCode,
}),
      }
    )

    const data = await response.json()

    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to update role.')
    }

    setUsers((previous) =>
      previous.map((user) =>
        user.id === userId
          ? {
              ...user,
              role: newRole,
              assigned_region_code: regionCode,
            }
          : user
      )
    )

    alert('User role updated successfully.')
  } catch (err) {
    alert(
      err instanceof Error
        ? err.message
        : 'Unable to update user role.'
    )

    fetchUsers()
  }
}

  async function updateUserStatus(
    userId: string,
    newStatus: string
  ) {
    try {
      const csrfToken = await getCsrfToken()

      const response = await fetch(
        `/api/admin/users/${userId}/status`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            account_status: newStatus,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to update account status.'
        )
      }

      setUsers((previous) =>
        previous.map((user) =>
          user.id === userId
            ? { ...user, account_status: newStatus }
            : user
        )
      )
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : 'Unable to update account status.'
      )

      fetchUsers()
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const filteredUsers = users.filter((user) => {
    const search = searchTerm.toLowerCase()

    return (
      user.full_name.toLowerCase().includes(search) ||
      user.email.toLowerCase().includes(search) ||
      user.role.toLowerCase().includes(search) ||
      user.account_status.toLowerCase().includes(search)
    )
  })

  const activeUsers = users.filter(
    (user) => user.account_status === 'active'
  ).length

  const suspendedUsers = users.filter(
    (user) => user.account_status === 'suspended'
  ).length

  function formatRole(role: string) {
    return role.replace(/_/g, ' ')
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  return (
    <div className="user-management-page">

      {/* Header */}
      <header className="user-management-header">
        <div className="user-management-header-inner">

          <div className="user-management-brand">
            <div className="user-management-brand-icon">
              <Eye size={23} />
            </div>

            <div>
              <h1>Super Admin Panel</h1>
              <p>ACCOUNT MANAGEMENT</p>
            </div>
          </div>

          <button
            onClick={onBack}
            className="user-management-back"
          >
            <ArrowLeft size={17} />
            Back to Dashboard
          </button>

        </div>
      </header>

      {/* Main Content */}
      <main className="user-management-main">

        {/* Page Heading */}
        <section className="user-management-heading">
          <div>
            <span className="user-management-eyebrow">
              ADMINISTRATION
            </span>

            <h2>User Management</h2>

            <p>
              Manage user accounts, assign system roles,
              and control account access.
            </p>
          </div>

          <div className="user-management-heading-icon">
            <Users size={34} />
          </div>
        </section>

        {/* Statistics */}
        <section className="user-management-stats">

          <div className="user-management-stat">
            <div className="user-management-stat-icon blue">
              <Users size={22} />
            </div>

            <div>
              <span>Total Users</span>
              <strong>{users.length}</strong>
            </div>
          </div>

          <div className="user-management-stat">
            <div className="user-management-stat-icon green">
              <UserCheck size={22} />
            </div>

            <div>
              <span>Active Accounts</span>
              <strong>{activeUsers}</strong>
            </div>
          </div>

          <div className="user-management-stat">
            <div className="user-management-stat-icon red">
              <UserX size={22} />
            </div>

            <div>
              <span>Suspended Accounts</span>
              <strong>{suspendedUsers}</strong>
            </div>
          </div>

        </section>

        {/* User Table Panel */}
        <section className="user-management-panel">

          <div className="user-management-panel-heading">
            <div>
              <h3>Registered Users</h3>

              <p>
                Manage registered accounts and their permissions.
              </p>
            </div>

            <span className="user-management-count">
              {filteredUsers.length} USER(S)
            </span>
          </div>

          {/* Search */}
          <div className="user-management-search">
            <Search size={18} />

            <input
              type="text"
              placeholder="Search by name, email, role, or status..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Loading */}
          {loading ? (
            <div className="user-management-message">
              <RefreshCw
                size={25}
                className="user-management-spinner"
              />
              <p>Loading user accounts...</p>
            </div>

          ) : error ? (

            /* Error */
            <div className="user-management-error">
              <p>{error}</p>

              <button
                onClick={fetchUsers}
                className="user-management-retry"
              >
                Try Again
              </button>
            </div>

          ) : filteredUsers.length === 0 ? (

            /* Empty State */
            <div className="user-management-empty">
              <Users size={38} />

              <h4>No users found</h4>

              <p>
                {searchTerm
                  ? 'Try using a different search term.'
                  : 'Registered accounts will appear here.'}
              </p>
            </div>

          ) : (

            /* Users Table */
            <div className="user-management-table-wrapper">
              <table className="user-management-table">

                <thead>
                  <tr>
                    <th>USER</th>
                    <th>ROLE</th>
                    <th>ACCOUNT STATUS</th>
                    <th>REGISTERED</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredUsers.map((user) => (
                    <tr key={user.id}>

                      {/* User Information */}
                      <td>
                        <div className="user-management-identity">

                          <div className="user-management-avatar">
                            <UserRound size={18} />
                          </div>

                          <div>
                            <strong>{user.full_name}</strong>
                            <span>{user.email}</span>
                          </div>

                        </div>
                      </td>

                      {/* Role */}
{/* Role */}
<td>
  {user.role === 'super_admin' ? (
    <span className="user-management-role super">
      <ShieldCheck size={13} />
      Super Admin
    </span>
  ) : (
    (() => {
      const selectedRole =
        selectedRoles[user.id] ?? user.role

      const requiresRegion =
        selectedRole === 'verifier' ||
        selectedRole === 'regional_admin'

      const selectedRegion =
        selectedRegions[user.id] ??
        user.assigned_region_code ??
        ''

      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          minWidth: '180px',
        }}>
          <select
            value={selectedRole}
            onChange={(e) =>
              setSelectedRoles((previous) => ({
                ...previous,
                [user.id]: e.target.value,
              }))
            }
            className="user-management-select"
          >
            <option value="public">Public</option>
            <option value="contributor">Contributor</option>
            <option value="verifier">Verifier</option>
            <option value="regional_admin">
              Regional Admin
            </option>
          </select>

          {requiresRegion && (
            <select
              value={selectedRegion}
              onChange={(e) =>
                setSelectedRegions((previous) => ({
                  ...previous,
                  [user.id]: e.target.value,
                }))
              }
              className="user-management-select"
            >
              <option value="">Select Assigned Region</option>

              {regions.map((region) => (
                <option
                  key={region.code}
                  value={region.code}
                >
                  {region.name}
                </option>
              ))}
            </select>
          )}

          {(selectedRole !== user.role ||
            (requiresRegion &&
              selectedRegion !== (user.assigned_region_code ?? ''))) && (
            <button
              type="button"
              disabled={requiresRegion && !selectedRegion}
              onClick={() =>
                updateUserRole(
                  user.id,
                  selectedRole,
                  requiresRegion ? selectedRegion : null
                )
              }
              style={{
                padding: '8px 12px',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background: 'rgba(62,207,118,1.00)',
                color: '#ffffff',
                fontWeight: 600,
              }}
            >
              Save Changes
            </button>
          )}
        </div>
      )
    })()
  )}
</td>

                      {/* Account Status */}
                      <td>
                        {user.role === 'super_admin' ? (
                          <span className="user-management-status">
                            <span />
                            Active
                          </span>
                        ) : (
                          <select
                            value={user.account_status}
                            onChange={(e) =>
                              updateUserStatus(
                                user.id,
                                e.target.value
                              )
                            }
                            className={`user-management-status-select ${
                              user.account_status
                            }`}
                          >
                            <option value="active">Active</option>
                            <option value="suspended">
                              Suspended
                            </option>
                          </select>
                        )}
                      </td>

                      {/* Registration Date */}
                      <td>
                        <div className="user-management-date">
                          <CalendarDays size={14} />
                          {formatDate(user.created_at)}
                        </div>
                      </td>

                    </tr>
                  ))}
                </tbody>

              </table>
            </div>
          )}

        </section>

        {/* Footer */}
        <footer className="user-management-footer">
          <Lock size={13} />
          Restricted administrative access
        </footer>

      </main>
    </div>
  )
}
