
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Building2,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  Pencil,
  MapPin,
  Globe,
} from 'lucide-react'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  useMap,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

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

type VerificationStatus =
  | 'unverified'
  | 'pending'
  | 'verified'
  | 'rejected'

type Organization = {
  id: number | string
  organization_name: string
  organization_type: string
  description: string | null
  public_email: string | null
  public_phone: string | null
  public_website: string | null
  public_address: string | null

  region_code: string | null
  province_code: string | null
  city_municipality_code: string | null
  sub_municipality_code: string | null
  barangay_code: string | null

  approximate_latitude: number | string | null
  approximate_longitude: number | string | null

  verification_status: VerificationStatus
  is_published: boolean
  created_at: string
}

type OrganizationManagementProps = {
  onBack: () => void
  userRole: 'regional_admin' | 'super_admin'
}

function LocationMap({
  latitude,
  longitude,
}: {
  latitude: number
  longitude: number
}) {
  const position: [number, number] = [latitude, longitude]

  return (
    <div className="om-location-map">
      <MapContainer
        center={position}
        zoom={15}
        scrollWheelZoom={false}
        style={{
          height: '300px',
          width: '100%',
          borderRadius: '12px',
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <CircleMarker
          center={position}
          radius={10}
          pathOptions={{
            color: '#ffffff',
            weight: 3,
            fillColor: 'rgba(62,207,118,1.00)',
            fillOpacity: 0.9,
          }}
        />
      </MapContainer>
    </div>
  )
}

function LocationDetail({
  label,
  value,
}: {
  label: string
  value: string | number | null | undefined
}) {
  return (
    <div className="om-detail-item">
      <span>{label}</span>
      <strong>{value || 'Not provided'}</strong>
    </div>
  )
}

export default function OrganizationManagement({
  onBack,
  userRole,
}: OrganizationManagementProps) {
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  const [selectedOrganization, setSelectedOrganization] =
    useState<Organization | null>(null)

  const [editingOrganization, setEditingOrganization] =
    useState<Organization | null>(null)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>('unverified')

  const [updatingVerification, setUpdatingVerification] = useState(false)
  const [verificationError, setVerificationError] = useState('')
  const [verificationSuccess, setVerificationSuccess] = useState('')

  const [updatingPublication, setUpdatingPublication] = useState(false)
  const [publicationError, setPublicationError] = useState('')
  const [publicationSuccess, setPublicationSuccess] = useState('')

  async function fetchOrganizations() {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(
        '/api/admin/organizations',
        { credentials: 'include' }
      )

      const responseText = await response.text()

      console.log('Organizations API status:', response.status)
      console.log('Organizations API response:', responseText)

      const data = JSON.parse(responseText)

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to load organizations.')
      }

      setOrganizations(data.organizations)

      if (selectedOrganization) {
        const updatedSelected = data.organizations.find(
          (organization: Organization) =>
            String(organization.id) === String(selectedOrganization.id)
        )

        if (updatedSelected) {
          setSelectedOrganization(updatedSelected)
          setVerificationStatus(updatedSelected.verification_status)
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function saveOrganization() {
    if (!editingOrganization) return

    if (
      !editingOrganization.organization_name.trim() ||
      !editingOrganization.organization_type.trim()
    ) {
      setSaveError('Organization name and type are required.')
      return
    }

    try {
      setSaving(true)
      setSaveError('')

      const csrfToken = await getCsrfToken()

      const response = await fetch(
        `/api/admin/organizations/${editingOrganization.id}`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            organization_name: editingOrganization.organization_name,
            organization_type: editingOrganization.organization_type,
            description: editingOrganization.description,
            public_email: editingOrganization.public_email,
            public_phone: editingOrganization.public_phone,
            public_website: editingOrganization.public_website,
            public_address: editingOrganization.public_address,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to update organization.')
      }

      const updatedOrganization: Organization = {
        ...selectedOrganization,
        ...editingOrganization,
        ...data.organization,
      } as Organization

      setOrganizations((previous) =>
        previous.map((organization) =>
          String(organization.id) === String(updatedOrganization.id)
            ? updatedOrganization
            : organization
        )
      )

      setSelectedOrganization(updatedOrganization)
      setEditingOrganization(null)
      setSaveError('')
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function updateVerificationStatus() {
    if (!selectedOrganization) return

    try {
      setUpdatingVerification(true)
      setVerificationError('')
      setVerificationSuccess('')

      const csrfToken = await getCsrfToken()

      const response = await fetch(
        `/api/admin/organizations/${selectedOrganization.id}/verification`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            verification_status: verificationStatus,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to update verification status.'
        )
      }

      const updatedOrganization: Organization = {
        ...selectedOrganization,
        ...data.organization,
      }

      setOrganizations((previous) =>
        previous.map((organization) =>
          String(organization.id) === String(updatedOrganization.id)
            ? updatedOrganization
            : organization
        )
      )

      setSelectedOrganization(updatedOrganization)
      setVerificationSuccess('Verification status updated successfully.')
    } catch (err) {
      setVerificationError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setUpdatingVerification(false)
    }
  }

  async function updatePublicationStatus() {
    if (!selectedOrganization) return

    const newPublicationStatus = !selectedOrganization.is_published

    try {
      setUpdatingPublication(true)
      setPublicationError('')
      setPublicationSuccess('')

      const csrfToken = await getCsrfToken()

      const response = await fetch(
        `/api/admin/organizations/${selectedOrganization.id}/publication`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            is_published: newPublicationStatus,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Failed to update publication status.'
        )
      }

      const updatedOrganization: Organization = {
        ...selectedOrganization,
        ...data.organization,
      }

      setOrganizations((previous) =>
        previous.map((organization) =>
          String(organization.id) === String(updatedOrganization.id)
            ? updatedOrganization
            : organization
        )
      )

      setSelectedOrganization(updatedOrganization)

      setPublicationSuccess(
        `Organization successfully ${
          newPublicationStatus ? 'published' : 'unpublished'
        }.`
      )
    } catch (err) {
      setPublicationError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setUpdatingPublication(false)
    }
  }

  useEffect(() => {
    fetchOrganizations()
  }, [])

  const filteredOrganizations = organizations.filter((organization) =>
    organization.organization_name
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  function getVerificationClass(status: VerificationStatus) {
    return `om-status om-status-${status}`
  }

  function getCoordinates(organization: Organization) {
    const latitude = Number(organization.approximate_latitude)
    const longitude = Number(organization.approximate_longitude)

    if (
      organization.approximate_latitude === null ||
      organization.approximate_longitude === null ||
      organization.approximate_latitude === undefined ||
      organization.approximate_longitude === undefined ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null
    }

    return { latitude, longitude }
  }

  return (
    <div className="organization-management">
      <div className="om-container">

        <button onClick={onBack} className="om-back-button">
          <ArrowLeft size={18} />
          <span>Back to Admin Dashboard</span>
        </button>

        <div className="om-page-header">
          <div>
            <span className="om-eyebrow">ADMINISTRATION</span>
            <h1>Organization Management</h1>
            <p>
              Manage registered organizations and directory listings.
            </p>
          </div>

          <div className="om-header-icon">
            <Building2 size={30} />
          </div>
        </div>

        <section className="om-toolbar">
          <div className="om-search-wrapper">
            <Search size={18} className="om-search-icon" />

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search organizations..."
              className="om-search-input"
            />
          </div>

          <button
            onClick={fetchOrganizations}
            disabled={loading}
            className="om-refresh-button"
          >
            <RefreshCw
              size={16}
              className={loading ? 'om-spinning' : ''}
            />
            Refresh
          </button>
        </section>

        <section className="om-card">
          <div className="om-card-header">
            <div>
              <h2>Registered Organizations</h2>
              <p>
                View and manage all registered organization records.
              </p>
            </div>

            <span className="om-count">
              {filteredOrganizations.length} organization(s)
            </span>
          </div>

          {loading ? (
            <div className="om-state">
              <RefreshCw size={24} className="om-spinning" />
              <p>Loading organizations...</p>
            </div>
          ) : error ? (
            <div className="om-state om-state-error">
              <p>{error}</p>

              <button
                onClick={fetchOrganizations}
                className="om-text-button"
              >
                Try again
              </button>
            </div>
          ) : filteredOrganizations.length === 0 ? (
            <div className="om-state">
              <Building2 size={30} />
              <p>
                {search
                  ? 'No organizations match your search.'
                  : 'No organizations found.'}
              </p>
            </div>
          ) : (
            <div className="om-table-wrapper">
              <table className="om-table">
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Type</th>
                    <th>Verification</th>
                    <th>Publication</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredOrganizations.map((organization) => (
                    <tr key={organization.id}>
                      <td>
                        <div className="om-organization-cell">
                          <div className="om-organization-icon">
                            <Building2 size={19} />
                          </div>

                          <div>
                            <p className="om-organization-name">
                              {organization.organization_name}
                            </p>

                            <span className="om-organization-address">
                              {organization.public_address ||
                                'No address provided'}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="om-type-label">
                          {organization.organization_type}
                        </span>
                      </td>

                      <td>
                        <span
                          className={getVerificationClass(
                            organization.verification_status
                          )}
                        >
                          {organization.verification_status.replace(
                            /_/g,
                            ' '
                          )}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`om-status ${
                            organization.is_published
                              ? 'om-status-published'
                              : 'om-status-unpublished'
                          }`}
                        >
                          {organization.is_published
                            ? 'Published'
                            : 'Unpublished'}
                        </span>
                      </td>

                      <td>
                        <button
                          onClick={() => {
                            setSelectedOrganization(organization)
                            setVerificationStatus(
                              organization.verification_status
                            )
                            setVerificationError('')
                            setVerificationSuccess('')
                            setPublicationError('')
                            setPublicationSuccess('')
                          }}
                          className="om-view-button"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedOrganization && (
          <section className="om-card om-details-card">
            <div className="om-card-header om-details-header">
              <div>
                <span className="om-eyebrow">ORGANIZATION PROFILE</span>
                <h2>Organization Details</h2>
                <p>
                  Complete registered organization information.
                </p>
              </div>

              <div className="om-header-actions">
                {userRole === 'super_admin' && (
                  <button
                    onClick={() => {
                      setEditingOrganization(selectedOrganization)
                      setSaveError('')
                    }}
                    className="om-edit-button"
                  >
                    <Pencil size={16} />
                    Edit Organization
                  </button>
                )}

                <button
                  onClick={() => {
                    setSelectedOrganization(null)
                    setEditingOrganization(null)
                    setVerificationError('')
                    setVerificationSuccess('')
                    setPublicationError('')
                    setPublicationSuccess('')
                  }}
                  className="om-close-button"
                  aria-label="Close organization details"
                >
                  <X size={19} />
                </button>
              </div>
            </div>

            <div className="om-details-grid">
              <LocationDetail
                label="Organization Name"
                value={selectedOrganization.organization_name}
              />

              <LocationDetail
                label="Organization Type"
                value={selectedOrganization.organization_type}
              />

              <LocationDetail
                label="Public Email"
                value={selectedOrganization.public_email}
              />

              <LocationDetail
                label="Public Phone"
                value={selectedOrganization.public_phone}
              />

              <div className="om-detail-item">
                <span>Website</span>
                <strong>
                  {selectedOrganization.public_website ? (
                    <a
                      href={selectedOrganization.public_website}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {selectedOrganization.public_website}
                    </a>
                  ) : (
                    'Not provided'
                  )}
                </strong>
              </div>

              <LocationDetail
                label="Public Address"
                value={selectedOrganization.public_address}
              />

              <div className="om-detail-item om-detail-full">
                <span>Description</span>
                <strong>
                  {selectedOrganization.description ||
                    'No description provided'}
                </strong>
              </div>
            </div>

            <div className="om-management-section">
              <div className="om-section-heading">
                <div className="om-section-icon">
                  <MapPin size={21} />
                </div>

                <div>
                  <h3>Registered Location</h3>
                  <p>
                    Administrative location information provided during
                    organization registration.
                  </p>
                </div>
              </div>

              <div className="om-details-grid">
                <LocationDetail
                  label="Region PSGC Code"
                  value={selectedOrganization.region_code}
                />

                <LocationDetail
                  label="Province PSGC Code"
                  value={selectedOrganization.province_code}
                />

                <LocationDetail
                  label="City / Municipality PSGC Code"
                  value={selectedOrganization.city_municipality_code}
                />

                <LocationDetail
                  label="Sub-municipality PSGC Code"
                  value={selectedOrganization.sub_municipality_code}
                />

                <LocationDetail
                  label="Barangay PSGC Code"
                  value={selectedOrganization.barangay_code}
                />
              </div>
            </div>

            <div className="om-management-section">
              <div className="om-section-heading">
                <div className="om-section-icon">
                  <Globe size={21} />
                </div>

                <div>
                  <h3>Approximate Organization Location</h3>
                  <p>
                    Generalized location for directory reference only.
                    This does not identify individual CCTV camera positions.
                  </p>
                </div>
              </div>

              {(() => {
                const coordinates = getCoordinates(selectedOrganization)

                if (!coordinates) {
                  return (
                    <div className="om-state">
                      <MapPin size={25} />
                      <p>
                        No approximate map location has been submitted
                        for this organization.
                      </p>
                    </div>
                  )
                }

                return (
                  <>
                    <div className="om-details-grid">
                      <LocationDetail
                        label="Approximate Latitude"
                        value={coordinates.latitude.toFixed(6)}
                      />

                      <LocationDetail
                        label="Approximate Longitude"
                        value={coordinates.longitude.toFixed(6)}
                      />
                    </div>

                    <div style={{ marginTop: '18px' }}>
                      <LocationMap
                        latitude={coordinates.latitude}
                        longitude={coordinates.longitude}
                      />
                    </div>

                    <p className="om-location-disclaimer">
                      <MapPin size={14} />
                      Approximate organization location only. Camera
                      positions, directions, and security layouts are
                      not displayed.
                    </p>
                  </>
                )
              })()}
            </div>

            <div className="om-details-grid">
              <div className="om-detail-item">
                <span>Verification Status</span>
                <strong>
                  <span
                    className={getVerificationClass(
                      selectedOrganization.verification_status
                    )}
                  >
                    {selectedOrganization.verification_status.replace(
                      /_/g,
                      ' '
                    )}
                  </span>
                </strong>
              </div>

              <div className="om-detail-item">
                <span>Publication Status</span>
                <strong>
                  <span
                    className={`om-status ${
                      selectedOrganization.is_published
                        ? 'om-status-published'
                        : 'om-status-unpublished'
                    }`}
                  >
                    {selectedOrganization.is_published
                      ? 'Published'
                      : 'Unpublished'}
                  </span>
                </strong>
              </div>
            </div>

            <div className="om-management-section">
              <div className="om-section-heading">
                <div className="om-section-icon">
                  <ShieldCheck size={21} />
                </div>

                <div>
                  <h3>Organization Verification</h3>
                  <p>
                    Review and update the organization's verification status.
                  </p>
                </div>
              </div>

              <div className="om-control-row">
                <div className="om-control-field">
                  <label htmlFor="om-verification-status">
                    Verification Status
                  </label>

                  <select
                    id="om-verification-status"
                    value={verificationStatus}
                    onChange={(e) => {
                      setVerificationStatus(
                        e.target.value as VerificationStatus
                      )
                      setVerificationError('')
                      setVerificationSuccess('')
                    }}
                    disabled={updatingVerification}
                    className="om-input"
                  >
                    <option value="unverified">Unverified</option>
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <button
                  onClick={updateVerificationStatus}
                  disabled={
                    updatingVerification ||
                    verificationStatus ===
                      selectedOrganization.verification_status
                  }
                  className="om-primary-button"
                >
                  {updatingVerification
                    ? 'Updating...'
                    : 'Update Verification'}
                </button>
              </div>

              {verificationError && (
                <p className="om-message om-message-error">
                  {verificationError}
                </p>
              )}

              {verificationSuccess && (
                <p className="om-message om-message-success">
                  {verificationSuccess}
                </p>
              )}
            </div>

            <div className="om-management-section">
              <div className="om-section-heading">
                <div className="om-section-icon">
                  <Building2 size={21} />
                </div>

                <div>
                  <h3>Organization Publication</h3>
                  <p>
                    Control whether this organization appears in the public
                    directory.
                  </p>
                </div>
              </div>

              <div className="om-publication-row">
                <div>
                  <span className="om-publication-label">
                    Current Publication Status
                  </span>

                  <span
                    className={`om-status ${
                      selectedOrganization.is_published
                        ? 'om-status-published'
                        : 'om-status-unpublished'
                    }`}
                  >
                    {selectedOrganization.is_published
                      ? 'Published'
                      : 'Unpublished'}
                  </span>
                </div>

                <button
                  onClick={updatePublicationStatus}
                  disabled={updatingPublication}
                  className={`om-publication-button ${
                    selectedOrganization.is_published
                      ? 'om-unpublish-button'
                      : 'om-publish-button'
                  }`}
                >
                  {updatingPublication
                    ? 'Updating...'
                    : selectedOrganization.is_published
                      ? 'Unpublish Organization'
                      : 'Publish Organization'}
                </button>
              </div>

              {publicationError && (
                <p className="om-message om-message-error">
                  {publicationError}
                </p>
              )}

              {publicationSuccess && (
                <p className="om-message om-message-success">
                  {publicationSuccess}
                </p>
              )}
            </div>
          </section>
        )}

        {userRole === 'super_admin' && editingOrganization && (
          <section className="om-card om-edit-card">
            <div className="om-card-header">
              <div>
                <span className="om-eyebrow">RECORD MANAGEMENT</span>
                <h2>Edit Organization</h2>
                <p>
                  Update the registered organization information.
                </p>
              </div>
            </div>

            <div className="om-edit-grid">
              <div className="om-form-field">
                <label htmlFor="om-name">Organization Name</label>
                <input
                  id="om-name"
                  type="text"
                  value={editingOrganization.organization_name}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      organization_name: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field">
                <label htmlFor="om-type">Organization Type</label>
                <input
                  id="om-type"
                  type="text"
                  value={editingOrganization.organization_type}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      organization_type: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field">
                <label htmlFor="om-email">Public Email</label>
                <input
                  id="om-email"
                  type="email"
                  value={editingOrganization.public_email || ''}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      public_email: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field">
                <label htmlFor="om-phone">Public Phone</label>
                <input
                  id="om-phone"
                  type="text"
                  value={editingOrganization.public_phone || ''}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      public_phone: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field">
                <label htmlFor="om-website">Website</label>
                <input
                  id="om-website"
                  type="text"
                  value={editingOrganization.public_website || ''}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      public_website: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field">
                <label htmlFor="om-address">Public Address</label>
                <input
                  id="om-address"
                  type="text"
                  value={editingOrganization.public_address || ''}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      public_address: e.target.value,
                    })
                  }
                  className="om-input"
                />
              </div>

              <div className="om-form-field om-form-full">
                <label htmlFor="om-description">Description</label>
                <textarea
                  id="om-description"
                  value={editingOrganization.description || ''}
                  onChange={(e) =>
                    setEditingOrganization({
                      ...editingOrganization,
                      description: e.target.value,
                    })
                  }
                  rows={4}
                  className="om-input om-textarea"
                />
              </div>
            </div>

            {saveError && (
              <p className="om-message om-message-error">
                {saveError}
              </p>
            )}

            <div className="om-form-actions">
              <button
                onClick={() => {
                  setEditingOrganization(null)
                  setSaveError('')
                }}
                disabled={saving}
                className="om-cancel-button"
              >
                Cancel
              </button>

              <button
                onClick={saveOrganization}
                disabled={saving}
                className="om-primary-button"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
