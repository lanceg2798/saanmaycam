
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './style.css'
import L from 'leaflet'

// Green glow marker for all maps
L.Marker.prototype.options.icon = L.divIcon({
  className: 'sm-marker',
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  popupAnchor: [0, -18],
})

import { GoogleOAuthProvider } from '@react-oauth/google'
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

console.log('Google Client ID diagnostic:', {
  exists: Boolean(googleClientId),
  hasNoExtraSpaces: googleClientId === googleClientId?.trim(),
  correctEnding: googleClientId?.endsWith('.apps.googleusercontent.com'),
  length: googleClientId?.length,
})
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
      <App />
    </GoogleOAuthProvider> 
  </React.StrictMode>,
)
