
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  FilePlus2,
  User,
  MapPin,
  Bell,
  X,
} from 'lucide-react'
import {
  MapContainer,
  TileLayer,
  GeoJSON,
  Marker,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import L from 'leaflet'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import 'leaflet/dist/leaflet.css'
import type { AuthUser } from './auth'
import psgcData from './data/psgc-2026.json'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'

async function getCsrfToken(): Promise<string> {
  const response = await fetch('/api/csrf', {
    method: 'GET',
    credentials: 'include',
  })

  const result = await response.json()

  if (!response.ok || !result.success || !result.csrfToken) {
    throw new Error('Unable to obtain CSRF token.')
  }

  return result.csrfToken
}

type ContributorDashboardProps = {
  user: AuthUser
  onBack: () => void
}

type Submission = {
  id: string
  organization_name: string
  organization_type: string
  submission_status: string
  reviewer_notes: string | null
  submitted_at: string
  reviewed_at: string | null
  evidence_count: number
}

type SubmissionHistory = {
  id: number
  action: string
  details: string | null
  created_at: string
  actor_name: string | null
}

type Notification = {
  id: number
  submission_id: number | null
  type: string
  title: string
  message: string
  is_read: boolean
  created_at: string
}

type PSGCEntry = {
  code: string
  name: string
  level:
    | 'region'
    | 'province'
    | 'city'
    | 'municipality'
    | 'sub_municipality'
    | 'barangay'
  parentCode: string | null
  regionCode: string
  provinceCode: string | null
  cityMunicipalityCode: string | null
}

const psgc = psgcData as PSGCEntry[]

type BarangayFeature = Feature<
  Geometry,
  Record<string, unknown>
>

const municipalityGeoJSONFiles = import.meta.glob(
  './data/municities/lowres/*.json',
  {
    eager: true,
    import: 'default',
  }
) as Record<string, FeatureCollection>

const normalizePSGC = (value: unknown): string => {
  return String(value ?? '')
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
}

function getSelectedBarangayFeature(
  regionCode: string,
  provinceCode: string,
  cityCode: string,
  barangayCode: string,
): BarangayFeature | null {
  for (const collection of Object.values(municipalityGeoJSONFiles)) {
    const feature = collection.features.find((item) => {
      const properties = item.properties ?? {}

      return (
        normalizePSGC(properties.adm1_psgc) === normalizePSGC(regionCode) &&
        (!provinceCode ||
  normalizePSGC(properties.adm2_psgc) === normalizePSGC(provinceCode)) &&
        normalizePSGC(properties.adm3_psgc) === normalizePSGC(cityCode) &&
        normalizePSGC(properties.adm4_psgc) === normalizePSGC(barangayCode)
      )
    })

    if (feature) {
      return feature as BarangayFeature
    }
  }

  return null
}

/*
 * Custom marker icon.
 * Uses inline SVG instead of Leaflet's default image assets.
 */
const approximateLocationIcon = L.divIcon({
  className: 'approximate-location-marker',
  html: `
    <svg
      width="36"
      height="46"
      viewBox="0 0 36 46"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M18 1C8.6 1 1 8.6 1 18C1 30 18 45 18 45C18 45 35 30 35 18C35 8.6 27.4 1 18 1Z"
        fill="rgba(62,207,118,1.00)"
        stroke="#ffffff"
        stroke-width="2"
      />
      <circle
        cx="18"
        cy="18"
        r="6"
        fill="#ffffff"
      />
    </svg>
  `,
  iconSize: [36, 46],
  iconAnchor: [18, 45],
})

function MapAutoZoom({
  boundary,
}: {
  boundary: BarangayFeature
}) {
  const map = useMap()

  useEffect(() => {
    const bounds = L.geoJSON(boundary).getBounds()

    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [25, 25],
        maxZoom: 16,
      })
    }
  }, [boundary, map])

  return null
}

function MapLocationClick({
  boundary,
  onLocationChange,
}: {
  boundary: BarangayFeature
  onLocationChange: (latitude: number, longitude: number) => void
}) {
  useMapEvents({
    click(event) {
      const { lat, lng } = event.latlng

      const insideBoundary = booleanPointInPolygon(
        [lng, lat],
        boundary as any,
      )

      if (!insideBoundary) {
        alert(
          'Please select a location inside the selected barangay boundary.',
        )
        return
      }

      onLocationChange(lat, lng)
    },
  })

  return null
}

export default function ContributorDashboard({
  user,
  onBack,
}: ContributorDashboardProps) {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [notificationLoading, setNotificationLoading] = useState(false)

  const [submissionHistories, setSubmissionHistories] = useState<
  Record<string, SubmissionHistory[]>
>({})

const [expandedTimelines, setExpandedTimelines] = useState<
  Record<string, boolean>
>({})

const [historyLoading, setHistoryLoading] = useState<
  Record<string, boolean>
>({})

  const [activePage, setActivePage] = useState<
    'overview' | 'submit' | 'profile'
  >('overview')

  const [selectedRegion, setSelectedRegion] = useState('')
  const [selectedProvince, setSelectedProvince] = useState('')
  const [selectedCity, setSelectedCity] = useState('')
  const [selectedSubMunicipality, setSelectedSubMunicipality] = useState('')
  const [selectedBarangay, setSelectedBarangay] = useState('')

  const [approximateLatitude, setApproximateLatitude] = useState<number | null>(null)
  const [approximateLongitude, setApproximateLongitude] = useState<number | null>(null)

  const [organizationName, setOrganizationName] = useState('')
  const [organizationType, setOrganizationType] = useState('')
  const [description, setDescription] = useState('')
  const [publicAddress, setPublicAddress] = useState('')
  const [publicEmail, setPublicEmail] = useState('')
  const [publicPhone, setPublicPhone] = useState('')
  const [publicWebsite, setPublicWebsite] = useState('')
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([])

  const [submitting, setSubmitting] = useState(false)
  const [submitMessage, setSubmitMessage] = useState('')
  const [submitError, setSubmitError] = useState('')
const isNCR = selectedRegion === '1300000000'
const selectedBarangayFeature =
  selectedRegion &&
  selectedCity &&
  selectedBarangay
    ? getSelectedBarangayFeature(
        selectedRegion,
        selectedProvince,
        selectedCity,
        selectedBarangay,
      )
    : null

  const regions = psgc.filter(
    (item) => item.level === 'region',
  )

  const provinces = psgc.filter(
    (item) =>
      item.level === 'province' &&
      item.regionCode === selectedRegion,
  )

const cities = psgc.filter(
  (item) =>
    (item.level === 'city' || item.level === 'municipality') &&
    (isNCR
      ? item.regionCode === selectedRegion && item.provinceCode === null
      : item.provinceCode === selectedProvince),
)
  const subMunicipalities = psgc.filter(
    (item) =>
      item.level === 'sub_municipality' &&
      item.parentCode === selectedCity,
  )

  const barangays = psgc.filter(
    (item) =>
      item.level === 'barangay' &&
      item.parentCode === (selectedSubMunicipality || selectedCity),
  )

  useEffect(() => {
    async function fetchSubmissions() {
      try {
        const response = await fetch(
          '/api/submissions/mine',
          {
            method: 'GET',
            credentials: 'include',
          },
        )

        const data = await response.json()

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to load submissions.')
        }

        setSubmissions(data.submissions || [])
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your submissions.',
        )
      } finally {
        setLoading(false)
      }
    }

    fetchSubmissions()
  }, [])


  useEffect(() => {
  async function fetchNotifications() {
    try {
      setNotificationLoading(true)

      const response = await fetch(
        '/api/notifications',
        {
          method: 'GET',
          credentials: 'include',
        },
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to load notifications.',
        )
      }

      setNotifications(data.notifications || [])
      setUnreadCount(data.unread_count || 0)
    } catch (error) {
      console.error('Fetch notifications error:', error)
    } finally {
      setNotificationLoading(false)
    }
  }

  fetchNotifications()
}, [])



  const toggleSubmissionTimeline = async (submissionId: string) => {
  const isExpanded = expandedTimelines[submissionId]

  setExpandedTimelines((prev) => ({
    ...prev,
    [submissionId]: !prev[submissionId],
  }))

  // If already opened, just collapse it.
  if (isExpanded) return

  // Don't fetch again if history is already loaded or loading.
  if (
    submissionHistories[submissionId] ||
    historyLoading[submissionId]
  ) {
    return
  }

  setHistoryLoading((prev) => ({
    ...prev,
    [submissionId]: true,
  }))

  try {
    const response = await fetch(
      `/api/submissions/${submissionId}/history`,
      {
        credentials: 'include',
      },
    )

    const data = await response.json()

    if (!response.ok || !data.success) {
      throw new Error(
        data.message || 'Failed to load submission history.',
      )
    }

    setSubmissionHistories((prev) => ({
      ...prev,
      [submissionId]: data.history || [],
    }))
  } catch (error) {
    console.error('Fetch submission history error:', error)
    alert('Unable to load submission timeline. Please try again.')

    setExpandedTimelines((prev) => ({
      ...prev,
      [submissionId]: false,
    }))
  } finally {
    setHistoryLoading((prev) => ({
      ...prev,
      [submissionId]: false,
    }))
  }
}


const markNotificationAsRead = async (notificationId: number) => {
  try {
    const csrfToken = await getCsrfToken()

    const response = await fetch(
      `/api/notifications/${notificationId}/read`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    const data = await response.json()

    if (!response.ok || !data.success) {
      throw new Error(
        data.message || 'Failed to mark notification as read.',
      )
    }

    setNotifications((prev) =>
      prev.map((notification) =>
        notification.id === notificationId
          ? { ...notification, is_read: true }
          : notification,
      ),
    )

    setUnreadCount((prev) => Math.max(0, prev - 1))
  } catch (error) {
    console.error('Mark notification as read error:', error)
    alert('Unable to update notification. Please try again.')
  }
}




  async function handleSubmit() {
    setSubmitMessage('')
    setSubmitError('')

    if (!organizationName.trim() || !organizationType) {
      setSubmitError('Organization name and type are required.')
      return
    }

if (
  !selectedRegion ||
  (!isNCR && !selectedProvince) ||
  !selectedCity ||
  !selectedBarangay
) {
  setSubmitError(
    'Please complete the region, province (if applicable), city/municipality, and barangay selections.',
  )
  return
}

    if (!selectedBarangayFeature) {
      setSubmitError(
        'The selected barangay boundary could not be loaded. Please check your selection.',
      )
      return
    }

    if (
      approximateLatitude === null ||
      approximateLongitude === null
    ) {
      setSubmitError(
        'Please select the approximate organization location on the map.',
      )
      return
    }

    if (evidenceFiles.length === 0) {
      setSubmitError('Please upload at least one supporting evidence file.')
      return
    }

    try {
      setSubmitting(true)

      const csrfToken = await getCsrfToken()
      const formData = new FormData()

      formData.append('organization_name', organizationName.trim())
      formData.append('organization_type', organizationType)
      formData.append('description', description)
      formData.append('public_address', publicAddress)
      formData.append('public_email', publicEmail)
      formData.append('public_phone', publicPhone)
      formData.append('public_website', publicWebsite)

      formData.append('region_code', selectedRegion)
      formData.append('province_code', selectedProvince)
      formData.append('city_municipality_code', selectedCity)
      formData.append('sub_municipality_code', selectedSubMunicipality)
      formData.append('barangay_code', selectedBarangay)

      formData.append(
        'approximate_latitude',
        String(approximateLatitude),
      )

      formData.append(
        'approximate_longitude',
        String(approximateLongitude),
      )

      evidenceFiles.forEach((file) => {
        formData.append('evidence', file)
      })

      const response = await fetch(
        '/api/submissions',
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'X-CSRF-Token': csrfToken,
          },
          body: formData,
        },
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to submit organization.',
        )
      }

      setSubmitMessage(
        'Organization submitted successfully! Your submission is now pending review.',
      )

      const refreshedResponse = await fetch(
        '/api/submissions/mine',
        {
          method: 'GET',
          credentials: 'include',
        },
      )

      const refreshedData = await refreshedResponse.json()

      if (refreshedResponse.ok && refreshedData.success) {
        setSubmissions(refreshedData.submissions || [])
      }

      setOrganizationName('')
      setOrganizationType('')
      setDescription('')
      setPublicAddress('')
      setPublicEmail('')
      setPublicPhone('')
      setPublicWebsite('')

      setSelectedRegion('')
      setSelectedProvince('')
      setSelectedCity('')
      setSelectedSubMunicipality('')
      setSelectedBarangay('')

      setApproximateLatitude(null)
      setApproximateLongitude(null)

      setEvidenceFiles([])
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while submitting.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="contributor-dashboard">
      <header className="contributor-header">
        <button
          onClick={onBack}
          className="contributor-back-button"
        >
          <ArrowLeft size={18} />
          Back to Directory
        </button>

        <nav className="contributor-nav">
          <button
            className={activePage === 'overview' ? 'active' : ''}
            onClick={() => setActivePage('overview')}
          >
            Overview
          </button>

          <button
            className={activePage === 'submit' ? 'active' : ''}
            onClick={() => setActivePage('submit')}
          >
            Submit Organization
          </button>

          <button
            className={activePage === 'profile' ? 'active' : ''}
            onClick={() => setActivePage('profile')}
          >
            Profile
          </button>
        </nav>

 
<div className="contributor-notification-wrapper">
  <button
    type="button"
    className="contributor-notification-button"
    onClick={() => setNotificationOpen((prev) => !prev)}
    aria-label="Notifications"
  >
    <Bell size={22} />

    {unreadCount > 0 && (
      <span className="contributor-notification-badge">
        {unreadCount > 99 ? '99+' : unreadCount}
      </span>
    )}
  </button>

  {notificationOpen && (
    <div className="contributor-notification-dropdown">
      <div className="contributor-notification-heading">
        <h3>Notifications</h3>

        <button
          type="button"
          onClick={() => setNotificationOpen(false)}
          aria-label="Close notifications"
        >
          <X size={18} />
        </button>
      </div>

      {notificationLoading && (
        <p className="contributor-notification-empty">
          Loading notifications...
        </p>
      )}

      {!notificationLoading && notifications.length === 0 && (
        <p className="contributor-notification-empty">
          You're all caught up! No notifications yet.
        </p>
      )}

      {!notificationLoading && notifications.map((notification) => (
        <div
          key={notification.id}
          className={`contributor-notification-item ${
            notification.is_read ? 'read' : 'unread'
          }`}
        >
          <div>
            <strong>{notification.title}</strong>

            <p>{notification.message}</p>

            <small>
              {new Date(notification.created_at).toLocaleString()}
            </small>
          </div>

          {!notification.is_read && (
            <button
              type="button"
              onClick={() => markNotificationAsRead(notification.id)}
            >
              Mark as read
            </button>
          )}
        </div>
      ))}
    </div>
  )}
</div>


        <div>
          <h1>Contributor Dashboard</h1>
          <p>Manage your organization submissions.</p>
        </div>
      </header>

      {activePage === 'overview' && (
        <>
          <section className="contributor-welcome">
            <div>
              <p>Welcome back,</p>
              <h2>{user.full_name}</h2>
              <span>{user.email}</span>
            </div>
            <User size={32} />
          </section>

          <section className="contributor-stats">
            <article className="contributor-stat-card">
              <Building2 size={24} />
              <div>
                <span>Total Submissions</span>
                <strong>{submissions.length}</strong>
              </div>
            </article>

            <article className="contributor-stat-card">
              <ClipboardList size={24} />
              <div>
                <span>Pending Review</span>
                <strong>
                  {submissions.filter(
                    (item) => item.submission_status === 'pending',
                  ).length}
                </strong>
              </div>
            </article>

            <article className="contributor-stat-card">
              <FilePlus2 size={24} />
              <div>
                <span>Approved</span>
                <strong>
                  {submissions.filter(
                    (item) => item.submission_status === 'approved',
                  ).length}
                </strong>
              </div>
            </article>
          </section>

          <section className="contributor-submissions">
            <div className="contributor-section-heading">
              <div>
                <h2>My Submissions</h2>
                <p>Track the status of your submitted organizations.</p>
              </div>
            </div>

            {loading && <p>Loading submissions...</p>}

            {!loading && error && (
              <p className="contributor-error">{error}</p>
            )}

            {!loading && !error && submissions.length === 0 && (
              <div className="contributor-empty-state">
                <Building2 size={36} />
                <h3>No submissions yet</h3>
                <p>Your submitted organizations will appear here.</p>
              </div>
            )}

            {!loading && !error && submissions.length > 0 && (
              <div className="contributor-submission-list">
                {submissions.map((submission) => (
                  <article
                    key={submission.id}
                    className="contributor-submission-item"
                  >
                    <div>
                      <h3>{submission.organization_name}</h3>
                      <p>{submission.organization_type}</p>
                      <small>
                        Submitted: {new Date(
                          submission.submitted_at,
                        ).toLocaleDateString()}
                      </small>
                    </div>

                    <span className="contributor-status">
                      {submission.submission_status.replace(/_/g, ' ')}
                    </span>

                    <button
  type="button"
  className="contributor-timeline-button"
  onClick={() => toggleSubmissionTimeline(submission.id)}
>
  {expandedTimelines[submission.id]
    ? 'Hide Activity Timeline'
    : 'View Activity Timeline'}
</button>

{expandedTimelines[submission.id] && (
  <div className="contributor-timeline">
    <h4>Submission Activity</h4>

    {historyLoading[submission.id] && (
      <p>Loading activity history...</p>
    )}

    {!historyLoading[submission.id] &&
      submissionHistories[submission.id]?.length === 0 && (
        <p>No activity history available yet.</p>
      )}

    {!historyLoading[submission.id] &&
      submissionHistories[submission.id]?.map((event) => (
        <div
          key={event.id}
          className="contributor-timeline-event"
        >
          <div className="contributor-timeline-dot" />

          <div>
            <strong>
              {event.action.replace(/_/g, ' ')}
            </strong>

            <p>
              {event.details || 'No additional details.'}
            </p>

            <small>
              {new Date(event.created_at).toLocaleString()}
            </small>

            <small>
              By: {event.actor_name || 'System'}
            </small>
          </div>
        </div>
      ))}
  </div>
)}

                    {submission.submission_status === 'returned_for_revision' && (
  <div className="contributor-reviewer-notes">
    <strong>Reviewer Comments</strong>
    <p>
      {submission.reviewer_notes?.trim() ||
        'No reviewer comments provided.'}
    </p>
  </div>
)}


                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {activePage === 'submit' && (
        <section className="contributor-submissions">
          <h2>Submit Organization</h2>
          <p>
            Provide the organization's information and administrative location.
          </p>

          <form
            className="contributor-form"
            onSubmit={(e) => {
              e.preventDefault()
              handleSubmit()
            }}
          >
            <label>Organization Name *</label>
            <input
              type="text"
              placeholder="Enter organization name"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              required
            />

            <label>Organization Type *</label>
            <select
              value={organizationType}
              onChange={(e) => setOrganizationType(e.target.value)}
              required
            >
              <option value="">Select Organization Type</option>
              <option value="Government">Government</option>
              <option value="Barangay">Barangay</option>
              <option value="Private Establishment">Private Establishment</option>
              <option value="Community-managed">Community-managed</option>
            </select>

            <label>Description</label>
            <textarea
              placeholder="Briefly describe the organization"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <label>Public Address</label>
            <textarea
              placeholder="Enter the organization's public address"
              rows={2}
              value={publicAddress}
              onChange={(e) => setPublicAddress(e.target.value)}
            />

            <label>Public Email</label>
            <input
              type="email"
              placeholder="organization@example.com"
              value={publicEmail}
              onChange={(e) => setPublicEmail(e.target.value)}
            />

            <label>Public Phone</label>
            <input
              type="tel"
              placeholder="Enter public contact number"
              value={publicPhone}
              onChange={(e) => setPublicPhone(e.target.value)}
            />

            <label>Public Website</label>
            <input
              type="url"
              placeholder="https://example.com"
              value={publicWebsite}
              onChange={(e) => setPublicWebsite(e.target.value)}
            />

            <label>Region *</label>
            <select
              value={selectedRegion}
              onChange={(e) => {
                setSelectedRegion(e.target.value)
                setSelectedProvince('')
                setSelectedCity('')
                setSelectedSubMunicipality('')
                setSelectedBarangay('')
                setApproximateLatitude(null)
                setApproximateLongitude(null)
              }}
              required
            >
              <option value="">Select Region</option>
              {regions.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>

            <label>
  Province {isNCR ? '(Not applicable for NCR)' : '*'}
</label>

<select
  value={selectedProvince}
  onChange={(e) => {
    setSelectedProvince(e.target.value)
    setSelectedCity('')
    setSelectedSubMunicipality('')
    setSelectedBarangay('')
    setApproximateLatitude(null)
    setApproximateLongitude(null)
  }}
  disabled={!selectedRegion || isNCR}
  required={!isNCR}
>
              <option value="">Select Province</option>
              {provinces.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>

            <label>City / Municipality *</label>
            <select
              value={selectedCity}
              onChange={(e) => {
                setSelectedCity(e.target.value)
                setSelectedSubMunicipality('')
                setSelectedBarangay('')
                setApproximateLatitude(null)
                setApproximateLongitude(null)
              }}
              disabled={!selectedRegion || (!isNCR && !selectedProvince)}
              required
            >
              <option value="">Select City / Municipality</option>
              {cities.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>

            <label>Sub-municipality</label>
            <select
              value={selectedSubMunicipality}
              onChange={(e) => {
                setSelectedSubMunicipality(e.target.value)
                setSelectedBarangay('')
                setApproximateLatitude(null)
                setApproximateLongitude(null)
              }}
              disabled={!selectedCity || subMunicipalities.length === 0}
            >
              <option value="">Select Sub-municipality (if applicable)</option>
              {subMunicipalities.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>

            <label>Barangay *</label>
            <select
              value={selectedBarangay}
              onChange={(e) => {
                setSelectedBarangay(e.target.value)
                setApproximateLatitude(null)
                setApproximateLongitude(null)
              }}
              disabled={!selectedCity}
              required
            >
              <option value="">Select Barangay</option>
              {barangays.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>

            {selectedBarangay && (
              <section className="approximate-location-section">
                <h3>
                  <MapPin size={18} />
                  Approximate Organization Location *
                </h3>

                <p>
                  Select an approximate location for the organization by
                  clicking inside the highlighted barangay boundary.
                  The marker represents the general organization location,
                  not individual CCTV camera positions.
                </p>

                {!selectedBarangayFeature && (
                  <p className="contributor-error">
                    Barangay boundary data could not be found.
                    Please verify the selected barangay.
                  </p>
                )}

                {selectedBarangayFeature && (
                  <>
                    <div
                      style={{
                        width: '100%',
                        height: '380px',
                        marginTop: '12px',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        border: '1px solid #24342e',
                      }}
                    >
                      <MapContainer
                        key={`${selectedRegion}-${selectedProvince}-${selectedCity}-${selectedBarangay}`}
                        center={[12.8797, 121.7740]}
                        zoom={5}
                        scrollWheelZoom
                        style={{
                          width: '100%',
                          height: '100%',
                        }}
                      >
                        <TileLayer
                          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />

                        <GeoJSON
                          data={selectedBarangayFeature}
                          style={{
                            color: 'rgba(62,207,118,1.00)',
                            weight: 3,
                            fillColor: 'rgba(62,207,118,1.00)',
                            fillOpacity: 0.25,
                          }}
                        />

                        <MapAutoZoom
                          boundary={selectedBarangayFeature}
                        />

                        <MapLocationClick
                          boundary={selectedBarangayFeature}
                          onLocationChange={(latitude, longitude) => {
                            setApproximateLatitude(latitude)
                            setApproximateLongitude(longitude)
                          }}
                        />

                        {approximateLatitude !== null &&
                          approximateLongitude !== null && (
                            <Marker
                              position={[
                                approximateLatitude,
                                approximateLongitude,
                              ]}
                              icon={approximateLocationIcon}
                            />
                          )}
                      </MapContainer>
                    </div>

                    <p style={{ marginTop: '12px' }}>
                      <strong>Instructions:</strong> Click the map to place
                      the approximate organization location. You can click
                      again to move the marker.
                    </p>

                    <div
                      style={{
                        padding: '12px',
                        marginTop: '10px',
                        borderRadius: '8px',
                        background: 'rgba(62,207,118,0.13)',
                        border: '1px solid rgba(62,207,118,0.55)',
                      }}
                    >
                      <strong>Location privacy notice</strong>
                      <p>
                        This is an approximate location only. Do not place
                        individual CCTV camera positions, directions,
                        coverage areas, or other sensitive security details.
                      </p>
                    </div>

                    {approximateLatitude !== null &&
                      approximateLongitude !== null && (
                        <p className="contributor-success">
                          <MapPin size={16} />
                          Approximate location selected successfully.
                          <br />
                          Latitude: {approximateLatitude.toFixed(6)}
                          <br />
                          Longitude: {approximateLongitude.toFixed(6)}
                        </p>
                      )}
                  </>
                )}
              </section>
            )}

            <label>Supporting Evidence *</label>
            <p>
              Upload official documents, public announcements, or other
              supporting records. Do not upload images showing camera
              positions, directions, wiring, or security layouts.
            </p>

            <input
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files || [])

                if (files.length > 5) {
                  alert('You can upload a maximum of 5 files.')
                  e.target.value = ''
                  setEvidenceFiles([])
                  return
                }

                const hasOversizedFile = files.some(
                  (file) => file.size > 5 * 1024 * 1024,
                )

                if (hasOversizedFile) {
                  alert('Each file must be 5 MB or smaller.')
                  e.target.value = ''
                  setEvidenceFiles([])
                  return
                }

                setEvidenceFiles(files)
              }}
            />

            {evidenceFiles.length > 0 && (
              <ul>
                {evidenceFiles.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    {file.name}
                  </li>
                ))}
              </ul>
            )}

            {submitMessage && (
              <p className="contributor-success">{submitMessage}</p>
            )}

            {submitError && (
              <p className="contributor-error">{submitError}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="contributor-submit-button"
            >
              {submitting ? 'Submitting...' : 'Submit Organization'}
            </button>
          </form>
        </section>
      )}

      {activePage === 'profile' && (
        <section className="contributor-submissions">
          <h2>My Profile</h2>
          <p><strong>Name:</strong> {user.full_name}</p>
          <p><strong>Email:</strong> {user.email}</p>
          <p><strong>Role:</strong> {user.role}</p>
        </section>
      )}
    </main>
  )
}
