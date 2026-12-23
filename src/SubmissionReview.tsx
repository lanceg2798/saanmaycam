
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  RefreshCw,
  Search,
  FileCheck,
  Clock,
  CheckCircle,
  XCircle,
  MessageSquare,
  MapPin,
} from 'lucide-react'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { AuthUser } from './auth'

type Submission = {
  id: number
  submitted_by: number
  organization_name: string
  organization_type: string
  region_code: string
  province_code: string | null
  city_municipality_code: string | null
  sub_municipality_code: string | null
  barangay_code: string | null
  description: string | null
  public_email: string | null
  public_phone: string | null
  public_website: string | null
  public_address: string | null
  approximate_latitude: number | string | null
  approximate_longitude: number | string | null
  submission_status: string
  reviewer_id: number | null
  reviewer_notes: string | null
  submitted_at: string
  reviewed_at: string | null
  submitted_by_name: string | null
  reviewer_name: string | null
  evidence: {
    id: number
    original_filename: string
    mime_type: string
    file_size_bytes: number
    created_at: string
  }[]
}

type SubmissionEvidence = {
  id: number
  original_filename: string
  mime_type: string
  file_size_bytes: number
  created_at: string
}

type SubmissionReviewProps = {
  user: AuthUser
  onBack: () => void
}

const API_URL = '/api/submissions'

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

function LocationMap({
  latitude,
  longitude,
}: {
  latitude: number
  longitude: number
}) {
  const position: [number, number] = [latitude, longitude]

  return (
    <div className="submission-review-location-map">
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

export default function SubmissionReview({
  user,
  onBack,
}: SubmissionReviewProps) {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedSubmission, setSelectedSubmission] =
    useState<Submission | null>(null)
  const [submissionEvidence, setSubmissionEvidence] =
    useState<SubmissionEvidence[]>([])
  const [evidenceLoading, setEvidenceLoading] = useState(false)
  const [evidenceError, setEvidenceError] = useState('')
  const [reviewerNotes, setReviewerNotes] = useState('')
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function fetchSubmissions() {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(API_URL, {
        method: 'GET',
        credentials: 'include',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Failed to load submissions.')
      }

      setSubmissions(result.submissions || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve submissions.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSubmissions()
  }, [])

  async function reviewSubmission(decision: string) {
    if (!selectedSubmission) return

    if (
      decision === 'rejected' &&
      !reviewerNotes.trim()
    ) {
      setError('Please provide a reason before rejecting a submission.')
      return
    }

    try {
      setProcessing(true)
      setError('')
      setMessage('')

      const csrfToken = await getCsrfToken()

      const response = await fetch(
        `${API_URL}/${selectedSubmission.id}/review`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            decision,
            reviewer_notes: reviewerNotes,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Review action failed.')
      }

      setMessage('Submission reviewed successfully.')
      setSelectedSubmission(null)
      setReviewerNotes('')
      await fetchSubmissions()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to review submission.'
      )
    } finally {
      setProcessing(false)
    }
  }

  const filteredSubmissions = submissions.filter((submission) => {
    const search = searchTerm.toLowerCase()

    return (
      submission.organization_name.toLowerCase().includes(search) ||
      submission.organization_type.toLowerCase().includes(search) ||
      (submission.submitted_by_name || '').toLowerCase().includes(search)
    )
  })

  const pendingCount = submissions.filter(
    (item) => item.submission_status === 'pending'
  ).length

  const reviewedCount = submissions.filter(
    (item) => item.submission_status !== 'pending'
  ).length

  function formatDate(date: string) {
    return new Date(date).toLocaleString()
  }

  function getCoordinates(submission: Submission) {
    const latitude = Number(submission.approximate_latitude)
    const longitude = Number(submission.approximate_longitude)

    if (
      submission.approximate_latitude === null ||
      submission.approximate_longitude === null ||
      submission.approximate_latitude === undefined ||
      submission.approximate_longitude === undefined ||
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

  async function downloadEvidence(evidence: SubmissionEvidence) {
    if (!selectedSubmission) return

    try {
      setEvidenceError('')

      const response = await fetch(
        `${API_URL}/${selectedSubmission.id}/evidence/${evidence.id}`,
        {
          method: 'GET',
          credentials: 'include',
        }
      )

      if (!response.ok) {
        throw new Error('Failed to download evidence file.')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = url
      link.download = evidence.original_filename

      document.body.appendChild(link)
      link.click()
      link.remove()

      window.URL.revokeObjectURL(url)
    } catch (err) {
      setEvidenceError(
        err instanceof Error
          ? err.message
          : 'Unable to download evidence.'
      )
    }
  }

  return (
    <div className="submission-review-page">
      <header className="submission-review-header">
        <button className="login-button" onClick={onBack}>
          <ArrowLeft size={16} />
          Back
        </button>

        <div>
          <h1>Submission Review</h1>
          <p>
            Review organization submissions and manage their status.
          </p>
        </div>

        <div className="submission-review-user">
          <strong>{user.full_name}</strong>
          <span>{user.role.replace(/_/g, ' ')}</span>
        </div>
      </header>

      <main className="submission-review-content">
        <section className="submission-review-stats">
          <div className="submission-review-stat">
            <Clock size={22} />
            <div>
              <span>Pending</span>
              <strong>{pendingCount}</strong>
            </div>
          </div>

          <div className="submission-review-stat">
            <FileCheck size={22} />
            <div>
              <span>Reviewed</span>
              <strong>{reviewedCount}</strong>
            </div>
          </div>

          <div className="submission-review-stat">
            <CheckCircle size={22} />
            <div>
              <span>Total</span>
              <strong>{submissions.length}</strong>
            </div>
          </div>
        </section>

        {message && (
          <div className="submission-review-success">
            {message}
          </div>
        )}

        {error && (
          <div className="submission-review-error">
            {error}
          </div>
        )}

        <section className="submission-review-panel">
          <div className="submission-review-toolbar">
            <div>
              <h2>Organization Submissions</h2>
              <p>Review and process submitted organization records.</p>
            </div>

            <button
              className="login-button"
              onClick={fetchSubmissions}
              disabled={loading}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>

          <div className="submission-review-search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search organization or submitter..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>

          {loading ? (
            <p className="submission-review-empty">
              Loading submissions...
            </p>
          ) : filteredSubmissions.length === 0 ? (
            <p className="submission-review-empty">
              No submissions found.
            </p>
          ) : (
            <div className="submission-review-list">
              {filteredSubmissions.map((submission) => (
                <button
                  key={submission.id}
                  className="submission-review-item"
                  onClick={() => {
                    setSelectedSubmission(submission)
                    setSubmissionEvidence(submission.evidence || [])
                    setReviewerNotes(submission.reviewer_notes || '')
                    setError('')
                    setMessage('')
                    setEvidenceError('')
                    setEvidenceLoading(false)
                  }}
                >
                  <div>
                    <strong>{submission.organization_name}</strong>
                    <span>
                      {submission.organization_type} · Submitted by{' '}
                      {submission.submitted_by_name || 'Unknown user'}
                    </span>
                    <small>
                      {formatDate(submission.submitted_at)}
                    </small>
                  </div>

                  <span
                    className={`submission-review-status ${submission.submission_status}`}
                  >
                    {submission.submission_status.replace(/_/g, ' ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {selectedSubmission && (
          <section className="submission-review-details">
            <div className="submission-review-toolbar">
              <div>
                <h2>Submission Details</h2>
                <p>Submission #{selectedSubmission.id}</p>
              </div>

              <button
                className="login-button"
                onClick={() => setSelectedSubmission(null)}
              >
                Close
              </button>
            </div>

            <div className="submission-review-fields">
              <div>
                <span>Organization Name</span>
                <strong>{selectedSubmission.organization_name}</strong>
              </div>

              <div>
                <span>Organization Type</span>
                <strong>{selectedSubmission.organization_type}</strong>
              </div>

              <div>
                <span>Submitted By</span>
                <strong>
                  {selectedSubmission.submitted_by_name || 'Unknown user'}
                </strong>
              </div>

              <div>
                <span>Submission Date</span>
                <strong>{formatDate(selectedSubmission.submitted_at)}</strong>
              </div>

              <div>
                <span>Public Email</span>
                <strong>{selectedSubmission.public_email || 'Not provided'}</strong>
              </div>

              <div>
                <span>Public Phone</span>
                <strong>{selectedSubmission.public_phone || 'Not provided'}</strong>
              </div>

              <div>
                <span>Public Website</span>
                <strong>{selectedSubmission.public_website || 'Not provided'}</strong>
              </div>

              <div>
                <span>Public Address</span>
                <strong>{selectedSubmission.public_address || 'Not provided'}</strong>
              </div>

              <div className="submission-review-full">
                <span>Description</span>
                <p>
                  {selectedSubmission.description || 'No description provided.'}
                </p>
              </div>
            </div>

            <div className="submission-review-location">
              <div>
                <h3>
                  <MapPin size={19} />
                  Approximate Organization Location
                </h3>
                <p>
                  Generalized location for directory reference only.
                  This does not identify individual CCTV camera positions.
                </p>
              </div>

              {(() => {
                const coordinates = getCoordinates(selectedSubmission)

                if (!coordinates) {
                  return (
                    <div className="submission-review-empty">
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
                    <div className="submission-review-fields">
                      <div>
                        <span>Approximate Latitude</span>
                        <strong>{coordinates.latitude.toFixed(6)}</strong>
                      </div>

                      <div>
                        <span>Approximate Longitude</span>
                        <strong>{coordinates.longitude.toFixed(6)}</strong>
                      </div>
                    </div>

                    <div style={{ marginTop: '18px' }}>
                      <LocationMap
                        key={`${selectedSubmission.id}-${coordinates.latitude}-${coordinates.longitude}`}
                        latitude={coordinates.latitude}
                        longitude={coordinates.longitude}
                      />
                    </div>

                    <p className="submission-review-location-disclaimer">
                      <MapPin size={14} />
                      Approximate organization location only. Camera
                      positions, directions, and security layouts are
                      not displayed.
                    </p>
                  </>
                )
              })()}
            </div>

            <div className="submission-review-evidence">
              <h3>Supporting Evidence</h3>
              <p>Documents and images submitted for verification.</p>

              {evidenceLoading ? (
                <p>Loading evidence...</p>
              ) : evidenceError ? (
                <p className="submission-review-error">
                  {evidenceError}
                </p>
              ) : submissionEvidence.length === 0 ? (
                <p>No supporting evidence uploaded.</p>
              ) : (
                <div className="submission-review-evidence-list">
                  {submissionEvidence.map((evidence) => (
                    <div
                      key={evidence.id}
                      className="submission-review-evidence-item"
                    >
                      <div>
                        <strong>{evidence.original_filename}</strong>
                        <span>
                          {evidence.mime_type} ·{' '}
                          {(evidence.file_size_bytes / 1024).toFixed(1)} KB
                        </span>
                        <small>
                          Uploaded: {formatDate(evidence.created_at)}
                        </small>
                      </div>

                      <button
                        type="button"
                        className="login-button"
                        onClick={() => downloadEvidence(evidence)}
                      >
                        Download
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedSubmission.submission_status === 'pending' ? (
              <div className="submission-review-actions">
                <label htmlFor="reviewer-notes">
                  <MessageSquare size={16} />
                  Reviewer Notes
                </label>

                <textarea
                  id="reviewer-notes"
                  rows={4}
                  maxLength={5000}
                  placeholder="Add feedback or explain the decision..."
                  value={reviewerNotes}
                  onChange={(event) => setReviewerNotes(event.target.value)}
                />

                <div className="submission-review-buttons">
                  <button
                    className="submission-review-approve"
                    onClick={() => reviewSubmission('approved')}
                    disabled={processing}
                  >
                    <CheckCircle size={16} />
                    Approve
                  </button>

                  <button
                    className="submission-review-revision"
                    onClick={() => reviewSubmission('returned_for_revision')}
                    disabled={processing}
                  >
                    <MessageSquare size={16} />
                    Request Revisions
                  </button>

                  <button
                    className="submission-review-reject"
                    onClick={() => reviewSubmission('rejected')}
                    disabled={processing}
                  >
                    <XCircle size={16} />
                    Reject
                  </button>
                </div>
              </div>
            ) : (
              <div className="submission-review-previous">
                <strong>
                  Review Status: {selectedSubmission.submission_status.replace(/_/g, ' ')}
                </strong>
                <p>
                  {selectedSubmission.reviewer_notes || 'No reviewer notes.'}
                </p>
                <span>
                  Reviewed by {selectedSubmission.reviewer_name || 'Unknown reviewer'}
                </span>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
