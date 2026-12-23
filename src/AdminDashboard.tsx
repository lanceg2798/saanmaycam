
import { useEffect, useState } from 'react'
import ActivityLogs from './ActivityLogs'
import {
  Eye,
  ShieldCheck,
  Users,
  Building2,
  FileCheck,
  ArrowLeft,
  LayoutDashboard,
  History,
  ChevronRight,
} from 'lucide-react'
import type { AuthUser } from './auth'
import UserManagement from './UserManagement'
import OrganizationManagement from './OrganizationManagement'

type AdminDashboardProps = {
  user: AuthUser
  onBack: () => void
}

type DashboardStats = {
  totalUsers: number
  totalOrganizations: number
  pendingSubmissions: number
  verifiedOrganizations: number
}

export default function AdminDashboard({
  user,
  onBack,
}: AdminDashboardProps) {
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [stats, setStats] = useState<DashboardStats | null>(null)

  const [showUserManagement, setShowUserManagement] = useState(false)
  const [showActivityLogs, setShowActivityLogs] = useState(false)
  const [showOrganizationManagement, setShowOrganizationManagement] =
    useState(false)

useEffect(() => {
  if (user.role === 'regional_admin') {
    setLoading(false)
    setMessage('Regional administrator access active.')
    return
  }

  async function checkAccess() {
    try {
      const response = await fetch(
        '/api/admin/dashboard',
        { credentials: 'include' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to load dashboard statistics.'
        )
      }

      setStats(data.stats)
      setMessage('Dashboard statistics loaded successfully.')
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load dashboard.'
      )
    } finally {
      setLoading(false)
    } 
  }

  checkAccess()
}, [user.role])

  if (showUserManagement) {
    return (
      <UserManagement
        onBack={() => setShowUserManagement(false)}
      />
    )
  }

  if (showActivityLogs) {
    return (
      <ActivityLogs
        onBack={() => setShowActivityLogs(false)}
      />
    )
  }

if (showOrganizationManagement) {
  return (
    <OrganizationManagement
      userRole={user.role as 'regional_admin' | 'super_admin'}
      onBack={() => setShowOrganizationManagement(false)}
    />
  )
}

  const dashboardCards = [
    {
      title: 'Total Organizations',
      value: stats?.totalOrganizations ?? 0,
      icon: Building2,
      description: 'Registered organizations',
      color: 'blue',
    },
    {
      title: 'Total Users',
      value: stats?.totalUsers ?? 0,
      icon: Users,
      description: 'Registered system accounts',
      color: 'purple',
      clickable: true,
    },
    {
      title: 'Pending Submissions',
      value: stats?.pendingSubmissions ?? 0,
      icon: FileCheck,
      description: 'Awaiting review',
      color: 'orange',
    },
    {
      title: 'Verified Organizations',
      value: stats?.verifiedOrganizations ?? 0,
      icon: ShieldCheck,
      description: 'Successfully verified',
      color: 'green',
    },
  ]

  return (
    <div className="admin-dashboard">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand">
            <div className="admin-brand-icon">
              <Eye size={27} />
            </div>

            <div>
              <h1>SaanMayCam</h1>
              <p>ADMINISTRATION PANEL</p>
            </div>
          </div>

          <button
            className="admin-back-button"
            onClick={onBack}
          >
            <ArrowLeft size={17} />
            Back to Website
          </button>
        </div>
      </header>

      <main className="admin-main">
        <section className="admin-welcome">
          <div>
            <div className="admin-eyebrow">
              <LayoutDashboard size={15} />
              {user.role === 'super_admin' ? 'SUPER ADMIN' : 'REGIONAL ADMIN'}
            </div>

            <h2>Admin Dashboard</h2>

            <p>
              Welcome back, <strong>{user.full_name}</strong>.
              Here's what's happening in your system.
            </p>
          </div>

          <div className="admin-welcome-icon">
            <ShieldCheck size={42} />
          </div>
        </section>

        <section className="admin-access-status">
          <div className="admin-access-icon">
            <ShieldCheck size={23} />
          </div>

          <div>
            <h3>Administrator Access</h3>
            <p>
              {loading
                ? 'Checking administrator access...'
                : message}
            </p>
          </div>

          {!loading && (
            <span className="admin-access-badge">
              Active
            </span>
          )}
        </section>

{user.role === 'super_admin' && (
  <section className="admin-overview">
    <div className="admin-section-heading">
      <div>
        <span>OVERVIEW</span>
        <h3>System Statistics</h3>
        <p>A summary of your platform's current records.</p>
      </div>
    </div>

    <div className="admin-stats-grid">
      {dashboardCards.map((item) => {
        const Icon = item.icon

        return (
          <button
            key={item.title}
            type="button"
            className={`admin-stat-card ${item.color} ${
              item.clickable ? 'clickable' : ''
            }`}
            onClick={() => {
              if (item.clickable) setShowUserManagement(true)
            }}
            disabled={!item.clickable}
          >
            <div className="admin-stat-top">
              <div className="admin-stat-icon">
                <Icon size={23} />
              </div>
              {item.clickable && <ChevronRight size={18} />}
            </div>

            <p>{item.title}</p>
            <strong>{loading ? '...' : item.value}</strong>
            <span>{item.description}</span>
          </button>
        )
      })}
    </div>
  </section>
)}

        <section className="admin-tools">
          <div className="admin-section-heading">
            <div>
              <span>MANAGEMENT</span>
              <h3>Administration Tools</h3>
              <p>Manage your platform and monitor system activities.</p>
            </div>
          </div>

          <div className="admin-tools-grid">
{user.role === 'super_admin' && (
  <button
    className="admin-tool-card"
    onClick={() => setShowUserManagement(true)}
  >
    <div className="admin-tool-icon purple">
      <Users size={24} />
    </div>

    <div className="admin-tool-content">
      <h4>User Management</h4>
      <p>
        Manage user accounts, roles, and account statuses.
      </p>
    </div>

    <ChevronRight size={20} className="admin-tool-arrow" />
  </button>
)}

            <button
              className="admin-tool-card"
              onClick={() => setShowOrganizationManagement(true)}
            >
              <div className="admin-tool-icon blue">
                <Building2 size={24} />
              </div>

              <div className="admin-tool-content">
                <h4>Organization Management</h4>
                <p>
                  Manage organization records, verification, and publication.
                </p>
              </div>

              <ChevronRight size={20} className="admin-tool-arrow" />
            </button>

{user.role === 'super_admin' && (
  <button
    className="admin-tool-card"
    onClick={() => setShowActivityLogs(true)}
  >
    <div className="admin-tool-icon green">
      <History size={24} />
    </div>

    <div className="admin-tool-content">
      <h4>Admin Activity Logs</h4>
      <p>
        Monitor administrative actions and account changes.
      </p>
    </div>

    <ChevronRight size={20} className="admin-tool-arrow" />
  </button>
)}
          </div>
        </section>

        <footer className="admin-footer">
          <ShieldCheck size={16} />
          <span>
            SaanMayCam · Administration Panel
          </span>
        </footer>
      </main>
    </div>
  )
}
