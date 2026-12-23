import { useEffect, useState } from 'react'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import countryGeoJSON from './data/country.json'
import psgcData from './data/psgc-2026.json'
import AuthModal from './AuthModal'
import { getCurrentUser, logoutUser, type AuthUser } from './auth'
import AdminDashboard from './AdminDashboard'
import SubmissionReview from './SubmissionReview'
import ContributorDashboard from './ContributorDashboard'

import {
  Eye,
  MapPin,
  Search,
  ShieldCheck,
  Building2,
  Menu,
  X,
  ChevronRight,
  Users,
  Info,
} from 'lucide-react'

import {
  MapContainer,
  TileLayer,
  GeoJSON,
  Marker,
  Popup,
  useMap,
} from 'react-leaflet'

delete (L.Icon.Default.prototype as any)._getIconUrl

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

type Organization = {
  id: number | string
  organization_name: string
  organization_type: string
  region_code: string | null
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
  verification_status: 'unverified' | 'pending' | 'verified' | 'rejected'
}

type OrganizationsResponse = {
  success: boolean
  count: number
  organizations: Organization[]
}

type PSGCEntry = {
  code: string
  name: string
  level: 'region' | 'province' | 'city' | 'municipality' | 'sub_municipality' | 'barangay'
  parentCode: string | null
  regionCode: string
  provinceCode: string | null
  cityMunicipalityCode: string | null
}

const psgc = psgcData as PSGCEntry[]
type GeoJSONFeatureCollection = {
  type: 'FeatureCollection'
  features: any[]
}

const municipalityGeoJSONFiles = import.meta.glob(
  './data/municities/lowres/*.json',
  {
    eager: true,
    import: 'default',
  }
) as Record<string, GeoJSONFeatureCollection>

const provinceGeoJSONFiles = import.meta.glob(
  './data/regions/lowres/*.json',
  {
    eager: true,
    import: 'default',
  }
) as Record<string, GeoJSONFeatureCollection>

const cityGeoJSONFiles = import.meta.glob(
  './data/provdists/lowres/*.json',
  {
    eager: true,
    import: 'default',
  }
) as Record<string, GeoJSONFeatureCollection>

const categories = [
  'ALL CCTV LOCATIONS',
  'GOVERNMENT',
  'BARANGAY',
  'PRIVATE ESTABLISHMENTS',
  'COMMUNITY-MANAGED',
]





function normalizePSGCCode(code: string | number) {
  return String(code).replace(/^0+/, '')
}
function getFeatureCenter(feature: any): [number, number] | null {
  if (!feature) return null

  try {
    const bounds = L.geoJSON(feature).getBounds()

    if (!bounds.isValid()) return null

    const center = bounds.getCenter()

    return [center.lat, center.lng]
  } catch (error) {
    console.error('Unable to calculate map center:', error)
    return null
  }
}

function getOrganizationMapCenter(
  organization: Organization
): [number, number] | null {
  const latitude = Number(organization.approximate_latitude)
  const longitude = Number(organization.approximate_longitude)

  if (
    organization.approximate_latitude === null ||
    organization.approximate_longitude === null ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null
  }

  return [latitude, longitude]
}
  
function RegionBoundary({
  regionName,
  provinceCode,
  cityCode,
  barangayCode,
}: {
  regionName: string
  provinceCode: string
  cityCode: string
  barangayCode: string
}) {
  const map = useMap()

  const normalize = (code: string | number) =>
    String(code).replace(/^0+/, '')

  // Region boundary
  const regionFeature = (countryGeoJSON as any).features.find(
    (item: any) => item.properties?.adm1_en === regionName
  )

  // Province / district boundary file
  const regionFile = Object.entries(provinceGeoJSONFiles).find(
    ([filename]) =>
      filename.includes(`-${regionFeature?.properties?.adm1_psgc}.`)
  )?.[1]

  const provinceFeature = regionFile?.features?.find(
    (feature: any) =>
      normalize(feature.properties?.adm2_psgc ?? '') ===
      normalize(provinceCode)
  )

  // City / Municipality boundary file
// City / Municipality boundary
const cityFeature = Object.values(cityGeoJSONFiles)
  .flatMap((file) => file.features ?? [])
  .find(
    (feature: any) =>
      normalizePSGCCode(feature.properties?.adm3_psgc ?? '') ===
      normalizePSGCCode(cityCode)
  )
  // Barangay boundary
  const municipalityFile = Object.entries(municipalityGeoJSONFiles).find(
    ([filename]) =>
      filename.includes(`-${normalize(cityCode)}.`)
  )?.[1]

  const barangayFeature = municipalityFile?.features?.find(
    (feature: any) =>
      normalize(feature.properties?.adm4_psgc ?? '') ===
      normalize(barangayCode)
  )

  // Select most specific available boundary
  const selectedFeature =
    barangayCode && barangayFeature
      ? barangayFeature
      : cityCode && cityFeature
        ? cityFeature
        : provinceCode && provinceFeature
          ? provinceFeature
          : regionFeature

  useEffect(() => {
    if (!selectedFeature) return

    const geoJson = L.geoJSON(selectedFeature as any)
    const bounds = geoJson.getBounds()

    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [20, 20],
        maxZoom: barangayCode ? 15 : cityCode ? 12 : provinceCode ? 10 : 8,
      })
    }
  }, [
    map,
    selectedFeature,
    regionName,
    provinceCode,
    cityCode,
    barangayCode,
  ])

  if (!selectedFeature) return null

  return (
    <GeoJSON
      key={`${regionName}-${provinceCode}-${cityCode}-${barangayCode}`}
      data={selectedFeature as any}
      style={{
        color: 'rgba(62,207,118,1.00)',
        weight: 2,
        fillColor: 'rgba(62,207,118,1.00)',
        fillOpacity: 0.10,
      }}
      onEachFeature={(feature, layer) => {
        const name =
          feature.properties?.adm4_en ||
          feature.properties?.adm3_en ||
          feature.properties?.adm2_en ||
          feature.properties?.adm1_en

        if (name) layer.bindTooltip(name)
      }}
    />
  )
}





function App() {
  useEffect(() => {
  let isMounted = true

  getCurrentUser()
    .then((result) => {
      if (isMounted && result.success && result.user) {
        setCurrentUser(result.user)
      }
    })
    .catch((error) => {
      console.error('Session check failed:', error)
    })

  return () => {
    isMounted = false
  }
}, [])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('ALL CCTV LOCATIONS')
  const [menuOpen, setMenuOpen] = useState(false)
// Authentication states
const [showAuthModal, setShowAuthModal] = useState(false)
const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
const [becomeContributor, setBecomeContributor] = useState(false)
const [showAdminDashboard, setShowAdminDashboard] = useState(false)
const [showSubmissionReview, setShowSubmissionReview] = useState(false)
const [showContributorDashboard, setShowContributorDashboard] = useState(false)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [loadingOrganizations, setLoadingOrganizations] = useState(true)
  const [organizationError, setOrganizationError] = useState('')

  const [selectedOrganization, setSelectedOrganization] =
    useState<Organization | null>(null)

  // Geographic filter states
  const [selectedRegion, setSelectedRegion] = useState('')
  const [selectedProvince, setSelectedProvince] = useState('')
  const [selectedCity, setSelectedCity] = useState('')
  const [selectedSubMunicipality, setSelectedSubMunicipality] = useState('')
  const [selectedBarangay, setSelectedBarangay] = useState('')


useEffect(() => {
  let isMounted = true

  const loadOrganizations = async () => {
    try {
      setLoadingOrganizations(true)
      setOrganizationError('')

      const response = await fetch(
        '/api/organizations'
      )

      if (!response.ok) {
        throw new Error('Failed to load organizations from the server.')
      }

      const data: OrganizationsResponse = await response.json()

      if (!data.success) {
        throw new Error('The server could not retrieve organizations.')
      }

if (isMounted) {
  console.log('API COUNT:', data.count)
  console.log('API ARRAY LENGTH:', data.organizations.length)

  setOrganizations(data.organizations)
}
    } catch (error) {
      if (isMounted) {
        setOrganizationError(
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred.'
        )
      }
    } finally {
      if (isMounted) {
        setLoadingOrganizations(false)
      }
    }
  }

  loadOrganizations()

  return () => {
    isMounted = false
  }
}, [])


  // Dynamic dropdown options from official PSGC data
  const selectedRegionRecord = psgc.find(
    (item) => item.level === 'region' && item.name === selectedRegion
  )

  const selectedProvinceRecord = psgc.find(
    (item) =>
      item.level === 'province' &&
      item.name === selectedProvince &&
      (!selectedRegionRecord || item.regionCode === selectedRegionRecord.code)
  )

  const selectedCityRecord = psgc.find(
    (item) =>
      (item.level === 'city' || item.level === 'municipality') &&
      item.name === selectedCity &&
      (!selectedRegionRecord || item.regionCode === selectedRegionRecord.code) &&
      (!selectedProvinceRecord || item.provinceCode === selectedProvinceRecord.code)
  )
console.log('SELECTED CITY RECORD:', selectedCityRecord)
  const regions = psgc.filter(
    (item) => item.level === 'region'
  )

  const provinces = psgc.filter(
    (item) =>
      item.level === 'province' &&
      (!selectedRegionRecord || item.regionCode === selectedRegionRecord.code)
  )

  const cities = psgc.filter(
    (item) =>
      (item.level === 'city' || item.level === 'municipality') &&
      (!selectedRegionRecord || item.regionCode === selectedRegionRecord.code) &&
      (!selectedProvinceRecord || item.provinceCode === selectedProvinceRecord.code)
  )

  const subMunicipalities = psgc.filter(
    (item) =>
      item.level === 'sub_municipality' &&
      (!selectedCityRecord || item.cityMunicipalityCode === selectedCityRecord.code)
  )

  const selectedSubMunicipalityRecord = subMunicipalities.find(
    (item) => item.name === selectedSubMunicipality
  )

  const barangays = psgc.filter(
    (item) =>
      item.level === 'barangay' &&
      (!selectedRegionRecord || item.regionCode === selectedRegionRecord.code) &&
      (!selectedProvinceRecord || item.provinceCode === selectedProvinceRecord.code) &&
      (!selectedCityRecord || item.cityMunicipalityCode === selectedCityRecord.code) &&
      (!selectedSubMunicipalityRecord || item.parentCode === selectedSubMunicipalityRecord.code)
  )


  // Match database organization records with PSGC geographic data
  const visibleOrganizations = organizations.filter((organization) => {
    const region = psgc.find(
      (item) =>
        item.level === 'region' &&
        item.code === organization.region_code
    )


    const province = psgc.find(
      (item) =>
        item.level === 'province' &&
        item.code === organization.province_code
    )

    const city = psgc.find(
      (item) =>
        (item.level === 'city' || item.level === 'municipality') &&
        item.code === organization.city_municipality_code
    )

    const subMunicipality = psgc.find(
      (item) =>
        item.level === 'sub_municipality' &&
        item.code === organization.sub_municipality_code
    )

    const barangay = psgc.find(
      (item) =>
        item.level === 'barangay' &&
        item.code === organization.barangay_code
    )

    const searchableText = [
      organization.organization_name,
      organization.organization_type,
      organization.description ?? '',
      region?.name ?? '',
      province?.name ?? '',
      city?.name ?? '',
      subMunicipality?.name ?? '',
      barangay?.name ?? '',
    ].join(' ').toLowerCase()

    const matchesSearch = searchableText.includes(search.toLowerCase())

const normalizedCategory = category.trim().toLowerCase()

const matchesCategory =
  normalizedCategory === 'all cctv locations' ||
  organization.organization_type.trim().toLowerCase() === normalizedCategory

    const matchesRegion =
      !selectedRegion || region?.name === selectedRegion

    const matchesProvince =
      !selectedProvince || province?.name === selectedProvince

    const matchesCity =
      !selectedCity || city?.name === selectedCity

    const matchesSubMunicipality =
      !selectedSubMunicipality ||
      subMunicipality?.name === selectedSubMunicipality

    const matchesBarangay =
      !selectedBarangay || barangay?.name === selectedBarangay

    return (
      matchesSearch &&
      matchesCategory &&
      matchesRegion &&
      matchesProvince &&
      matchesCity &&
      matchesSubMunicipality &&
      matchesBarangay
    )
  })

      console.log('VISIBLE ORGANIZATIONS:', visibleOrganizations.length)
console.table(visibleOrganizations)




 
  // Map position
const mapCenter: [number, number] = [12.8797, 121.7740]

const mapZoom = 5

if (
  showContributorDashboard &&
  currentUser?.role === 'contributor'
) {
  return (
    <ContributorDashboard
      user={currentUser}
      onBack={() => setShowContributorDashboard(false)}
    />
  )
}

if (
  showSubmissionReview &&
  currentUser &&
  ['verifier', 'regional_admin', 'super_admin'].includes(currentUser.role)
) {
  return (
    <SubmissionReview
      user={currentUser}
      onBack={() => setShowSubmissionReview(false)}
    />
  )
}
if (
  showAdminDashboard &&
  currentUser &&
  ['regional_admin', 'super_admin'].includes(currentUser.role)
) {
  return (
    <AdminDashboard
      user={currentUser}
      onBack={() => setShowAdminDashboard(false)}
    />
  )
}
  return (
    <div className="app">
      <header className="navbar">
        <a className="brand" href="#">
          <div className="brand-icon">
            <Eye size={23} />
          </div>
          <div>
            <strong>SAANMAYCAM</strong>
<small>PHILIPPINE CCTV DIRECTORY</small>
          </div>
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>

        <nav className={menuOpen ? 'nav-links open' : 'nav-links'}>
          <a className="active" href="#home">Home</a>
          <a href="#directory">CCTV Directory</a>
          <a href="#about">About</a>
          {['regional_admin', 'super_admin'].includes(currentUser?.role ?? '') && (
  <button
    className="login-button"
    onClick={() => setShowAdminDashboard(true)}
  >
    Admin Dashboard
  </button>
)}

{currentUser?.role === 'contributor' && (
  <button
    className="login-button"
    onClick={() => setShowContributorDashboard(true)}
  >
    Contributor Dashboard
  </button>
)}

{currentUser &&
  ['verifier', 'regional_admin', 'super_admin'].includes(currentUser.role) && (
    <button
      className="login-button"
      onClick={() => setShowSubmissionReview(true)}
    >

      Submission Review
    </button>
)}
          {currentUser ? (
  <div className="nav-user">
    <span>{currentUser.full_name}</span>
    <button
      className="login-button"
      onClick={async () => {
  try {
    await logoutUser()
  } catch (error) {
    console.error('Logout failed:', error)
  } finally {
    setCurrentUser(null)
  }
}}
    >
      Sign Out
    </button>
  </div>
) : (
  <>
    <button
      className="login-button"
      onClick={() => {
        setBecomeContributor(true)
        setShowAuthModal(true)
      }}
    >
      Be a Contributor
    </button>

    <button
      className="login-button"
      onClick={() => {
        setBecomeContributor(false)
        setShowAuthModal(true)
      }}
    >
      Sign In
    </button>
  </>
)}
        </nav>
      </header>
{showAuthModal && (
  <AuthModal
    becomeContributor={becomeContributor}
    onClose={() => setShowAuthModal(false)}
    onAuthSuccess={(user) => {
      setCurrentUser(user)
    }}
  />
)}
      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <div className="eyebrow">
              <ShieldCheck size={25} />
              PHILIPPINE PUBLIC CCTV DIRECTORY
            </div>

            <h1>
              FIND CCTV RESOURCES<br />
              <span>Where you can contact them easily.</span>
            </h1>

            <p>
              A centralized directory of publicly documented CCTV
              infrastructure across the Philippines, helping communities
              identify the appropriate organizations to contact.
            </p>

            <div className="hero-actions">
              <a href="#directory" className="primary-button">
                FIND NOW <ChevronRight size={20} />
              </a>
              <a href="#about" className="secondary-button">
                LEARN MORE
              </a>
            </div>
          </div>

          <div className="hero-visual">
            <div className="visual-circle circle-one"></div>
            <div className="visual-circle circle-two"></div>
            <div className="visual-card">
              <div className="visual-card-top">
                <div className="camera-symbol">
                  <Eye size={30} />
                </div>
                <span>PUBLIC DIRECTORY</span>
              </div>
              <div className="visual-map">
                <MapPin size={42} />
                <div className="map-dot dot-one"></div>
                <div className="map-dot dot-two"></div>
                <div className="map-dot dot-three"></div>
              </div>
              <div className="visual-card-bottom">
                <ShieldCheck size={22} />
                GENERALIZED LOCATION INFORMATION
              </div>
            </div>
          </div>
        </section>

        <section className="stats">
          <div className="stat-item">
            <MapPin />
            <div>
              <strong>NATIONWIDE</strong>
              <span>Geographic Coverage</span>
            </div>
          </div>
          <div className="stat-item">
            <Building2 />
            <div>
              <strong>MULTIPLE SECTORS</strong>
              <span>Organization Types</span>
            </div>
          </div>
          <div className="stat-item">
            <ShieldCheck />
            <div>
              <strong>VERIFIED ENTRIES</strong>
              <span>Moderated Information</span>
            </div>
          </div>
          <div className="stat-item">
            <Users />
            <div>
              <strong>COMMUNITY</strong>
              <span>Information Contributors</span>
            </div>
          </div>
        </section>

        <section className="directory-section" id="directory">
          <div className="section-heading">
            <div>
              <span className="section-label">EXPLORE THE PLATFORM</span>
              <h2>CCTV DIRECTORY</h2>
              <p>
                FIND ORGANIZATIONS AND PUBLICLY DOCUMENTED CCTV RESOURCES.
              </p>
            </div>
            <span className="directory-tag">
              <ShieldCheck size={20} /> PUBLIC INFORMATION ONLY
            </span>
          </div>

          <div className="search-panel">
            <div className="search-input">
              <Search size={19} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by city, municipality, barangay..."
              />
            </div>
            <button className="search-button">Search</button>
          </div>

          <div className="filter-list">
            {categories.map((item) => (
              <button
                key={item}
                onClick={() => setCategory(item)}
                className={
                  category === item ? 'filter active-filter' : 'filter'
                }
              >
                {item}
              </button>
            ))}
          </div>

          {/* Geographic Filters */}
          <div className="location-filters">
            <div className="location-filter-heading">
              <MapPin size={25} />
              <div>
                <strong>Filter By Location</strong>
                <span>
                  Please select an area to narrow your result
                </span>
              </div>
            </div>

            <div className="location-filter-grid">
              <label>
                Region
                <select
                  value={selectedRegion}
                  onChange={(e) => {
                    setSelectedRegion(e.target.value)
                    setSelectedProvince('')
                    setSelectedCity('')
                    setSelectedSubMunicipality('')
                    setSelectedBarangay('')
                  }}
                >
                  <option value="">All Regions</option>
                  {regions.map((item) => (
                    <option key={item.code} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Province
                <select
                  value={selectedProvince}
                  onChange={(e) => {
                    setSelectedProvince(e.target.value)
                    setSelectedCity('')
                    setSelectedSubMunicipality('')
                    setSelectedBarangay('')
                  }}
                >
                  <option value="">All Provinces</option>
                  {provinces.map((item) => (
                    <option key={item.code} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                City / Municipality
                <select
                  value={selectedCity}
                  onChange={(e) => {
                    setSelectedCity(e.target.value)
                    setSelectedSubMunicipality('')
                    setSelectedBarangay('')
                  }}
                >
                  <option value="">All Cities / Municipalities</option>
                  {cities.map((item) => (
                    <option key={item.code} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              {subMunicipalities.length > 0 && (
                <label>
                  Sub-municipality
                  <select
                    value={selectedSubMunicipality}
                    onChange={(e) => {
                      setSelectedSubMunicipality(e.target.value)
                      setSelectedBarangay('')
                    }}
                  >
                    <option value="">All Sub-municipalities</option>
                    {subMunicipalities.map((item) => (
                      <option key={item.code} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label>
                Barangay
                <select
                  value={selectedBarangay}
                  onChange={(e) => setSelectedBarangay(e.target.value)}
                >
                  <option value="">All Barangays</option>
                  {barangays.map((item) => (
                    <option key={item.code} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              className="reset-filters"
              onClick={() => {
                setSelectedRegion('')
                setSelectedProvince('')
                setSelectedCity('')
                setSelectedSubMunicipality('')
                setSelectedBarangay('')
                setCategory('ALL CCTV LOCATIONS')
                setSearch('')
              }}
            >
              RESET FILTER
            </button>
          </div>

          {/* Interactive Map */}
          <div className="map-wrapper">
            <div className="map-heading">
              <div>
                <h3>Philippine CCTV Directory Map</h3>
                <p>
                  Explore generalized directory areas across the Philippine Map
                </p>
              </div>

              <span className="map-count">
                {visibleOrganizations.length} organizations
              </span>
            </div>

            <MapContainer
              key={`${selectedRegion}-${selectedProvince}-${selectedCity}-${selectedSubMunicipality}-${selectedBarangay}-${visibleOrganizations.map((item) => item.id).join(',')}`}
              center={mapCenter}
              zoom={mapZoom}
              minZoom={5}
              maxZoom={20}
              scrollWheelZoom={true}
              doubleClickZoom={true}
              className="philippines-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {visibleOrganizations.map((organization) => {
const position = getOrganizationMapCenter(organization)

console.log('MAP POSITION CHECK:', {
  name: organization.organization_name,
  region: organization.region_code,
  province: organization.province_code,
  city: organization.city_municipality_code,
  latitude: organization.approximate_latitude,
  longitude: organization.approximate_longitude,
  position,
})

if (!position) return null

  return (
    <Marker
      key={organization.id}
      position={position}
      eventHandlers={{
        click: () => setSelectedOrganization(organization),
      }}
    >
<Popup>
  <div className="map-popup">
    <strong>{organization.organization_name}</strong>

    <p>{organization.organization_type}</p>

    <span>
      ✓ Verified Organization
    </span>

    <button
      className="map-popup-button"
      onClick={() => setSelectedOrganization(organization)}
    >
      View Details
    </button>
  </div>
</Popup>
    </Marker>
  )
})}
{selectedRegion && (
  <RegionBoundary
    regionName={selectedRegion}
    provinceCode={
      selectedProvinceRecord?.code ??
      selectedCityRecord?.provinceCode ??
      ''
    }
    cityCode={selectedCityRecord?.code ?? ''}
    barangayCode={
      barangays.find((item) => item.name === selectedBarangay)?.code ?? ''
    }
  />
)}

            </MapContainer>

            <div className="map-disclaimer">
              <ShieldCheck size={17} />
              <span>
                Demonstration data only. Markers represent illustrative
                city-level areas, not verified CCTV installations or camera positions.
              </span>
            </div>
          </div>

          {/* Filtered Organization Directory */}
          <div className="organization-results">
            <div className="results-heading">
              <div>
                <span className="section-label">DIRECTORY RESULTS</span>
                <h3>Organizations in Selected Area</h3>
              </div>
              <span className="results-count">
                {visibleOrganizations.length} results
              </span>
            </div>

            {loadingOrganizations && (
  <p>Loading organizations from database...</p>
)}

{organizationError && (
  <p className="error-message">{organizationError}</p>
)}

           
{visibleOrganizations.length > 0 ? (
  <div className="organization-grid">
    {visibleOrganizations.map((organization) => {
      const region = psgc.find(
        (item) =>
          item.level === 'region' &&
          item.code === organization.region_code
      )

      const province = psgc.find(
        (item) =>
          item.level === 'province' &&
          item.code === organization.province_code
      )

      const city = psgc.find(
        (item) =>
          (item.level === 'city' || item.level === 'municipality') &&
          item.code === organization.city_municipality_code
      )

      const locationLabel = [
        city?.name,
        province?.name,
        region?.name,
      ].filter(Boolean).join(', ')

      return (
        <div className="organization-card" key={organization.id}>
          <div className="organization-card-icon">
            <Building2 size={22} />
          </div>

          <div className="organization-card-content">
            <div className="organization-badges">
              <span className="organization-category">
                {organization.organization_type}
              </span>

              <span
                className={`verification-badge ${organization.verification_status}`}
              >
                {organization.verification_status === 'verified'
                  ? '✓ Verified'
                  : organization.verification_status === 'pending'
                    ? '◷ Pending'
                    : organization.verification_status === 'rejected'
                      ? 'Rejected'
                      : 'Unverified'}
              </span>
            </div>

            <h4>{organization.organization_name}</h4>

            <p>
              <MapPin size={14} />
              {locationLabel || 'Location details unavailable'}
            </p>

            {organization.organization_name.toLowerCase().includes('demo') && (
              <span className="organization-demo">
                TEST RECORD
              </span>
            )}

            <button
              className="view-details-button"
              onClick={() => setSelectedOrganization(organization)}
            >
              View Details <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )
    })}
  </div>
) : (
  <div className="no-results">
    <Search size={27} />
    <h4>No matching records found</h4>
    <p>
      Try changing your search or location filters.
    </p>
  </div>
)}

          </div>
        </section>


{selectedOrganization && (
  <div className="organization-profile-overlay">
    <div className="organization-profile">
      <div className="profile-header">
        <div>
          <span className="section-label">ORGANIZATION PROFILE</span>
          <h2>{selectedOrganization.organization_name}</h2>
        </div>

        <button
          className="profile-close-button"
          onClick={() => setSelectedOrganization(null)}
          aria-label="Close organization profile"
        >
          <X size={22} />
        </button>
      </div>

      <div className="profile-category">
        {selectedOrganization.organization_type}
      </div>

      <span
        className={`verification-badge ${selectedOrganization.verification_status}`}
      >
        {selectedOrganization.verification_status === 'verified'
          ? '✓ Verified'
          : selectedOrganization.verification_status === 'pending'
            ? '◷ Pending'
            : selectedOrganization.verification_status === 'rejected'
              ? 'Rejected'
              : 'Unverified'}
      </span>

      <p className="verification-explanation">
        {selectedOrganization.verification_status === 'verified'
          ? 'This organization has been reviewed by an authorized directory verifier.'
          : 'This organization has not yet been confirmed as a verified directory entry.'}
      </p>

      <p className="profile-description">
        {selectedOrganization.description || 'No description available.'}
      </p>

      <div className="profile-details">
        <div>
          <MapPin size={18} />
          <span>
            <strong>Address</strong>
            {selectedOrganization.public_address || 'Not publicly available'}
          </span>
        </div>

        <div>
          <Info size={18} />
          <span>
            <strong>Email</strong>
            {selectedOrganization.public_email || 'Not publicly available'}
          </span>
        </div>

        <div>
          <Info size={18} />
          <span>
            <strong>Phone</strong>
            {selectedOrganization.public_phone || 'Not publicly available'}
          </span>
        </div>

        {selectedOrganization.public_website && (
          <div>
            <Info size={18} />
            <span>
              <strong>Website</strong>
              <a
                href={selectedOrganization.public_website}
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit organization website
              </a>
            </span>
          </div>
        )}
      </div>

      <div className="profile-notice">
        <ShieldCheck size={18} />
        <p>
          This directory does not operate CCTV systems or guarantee
          footage availability. Contact the organization directly
          for lawful footage inquiries.
        </p>
      </div>

      <button
        className="profile-back-button"
        onClick={() => setSelectedOrganization(null)}
      >
        Back to Directory
      </button>
    </div>
  </div>
)}


        <section className="information-section" id="about">
          <div className="information-icon">
            <Info size={24} />
          </div>
          <div>
            <h3>About SaanMayCam</h3>
            <p>
              SaanMayCam is designed to help individuals identify
              organizations that may be able to assist with lawful CCTV
              footage inquiries. It does not operate cameras, provide
              live feeds, or guarantee footage availability.
            </p>
          </div>
        </section>
      </main>

      <footer>
        <div className="footer-brand">SAANMAYCAM</div>
        <p>
          Public information. Community coordination. Responsible access.
        </p>
        <small>© 2026 SaanMayCam</small>
      </footer>
    </div>
  )
}


export default App
