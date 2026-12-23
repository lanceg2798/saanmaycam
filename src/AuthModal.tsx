
import { useState, type FormEvent } from 'react'
import { GoogleLogin } from '@react-oauth/google'
import {
  loginUser,
  registerUser,
  googleLoginUser,
  type AuthUser,
} from './auth'
import {
  Eye, X, ShieldCheck } from 'lucide-react'

type AuthModalProps = {
  onClose: () => void
  onAuthSuccess: (user: AuthUser) => void
  becomeContributor: boolean
}

function AuthModal({
  onClose,
  onAuthSuccess,
  becomeContributor,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    setError('')
    setSuccess('')

    if (mode === 'register') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }

      if (password.length < 12) {
        setError('Password must be at least 12 characters long.')
        return
      }
    }

    try {
      setLoading(true)

      if (mode === 'register') {
        const result = await registerUser(
  fullName,
  email,
  password,
  becomeContributor
)

        if (!result.success) {
          setError(result.message || 'Registration failed.')
          return
        }

        setSuccess('Account created successfully! You can now sign in.')
        setMode('login')
        setPassword('')
        setConfirmPassword('')
      } else {
        const result = await loginUser(
  email,
  password,
  becomeContributor
)

        if (!result.success || !result.user) {
          setError(result.message || 'Login failed.')
          return
        }

        onAuthSuccess(result.user)
        onClose()
      }
    } catch {
      setError('Unable to connect to the server. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="auth-overlay"
      onClick={onClose}
    >
      <div
        className="auth-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="auth-close-button"
          onClick={onClose}
          aria-label="Close authentication"
        >
          <X size={22} />
        </button>

        <div className="auth-brand-icon">
          <Eye size={28} />
        </div>

        <span className="section-label">SaanMayCam</span>

        <h2>
          {mode === 'login' ? 'Welcome Back' : 'Create Your Account'}
        </h2>

        <p className="auth-description">
          {mode === 'login'
            ? 'Sign in to access your community account.'
            : 'Join the community and contribute public information.'}
        </p>

        <div className="auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'auth-tab active' : 'auth-tab'}
            onClick={() => {
              setMode('login')
              setError('')
              setSuccess('')
            }}
          >
            Sign In
          </button>

          <button
            type="button"
            className={mode === 'register' ? 'auth-tab active' : 'auth-tab'}
            onClick={() => {
              setMode('register')
              setError('')
              setSuccess('')
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label className="auth-field">
              Full Name
              <input
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Enter your full name"
                autoComplete="name"
                required
              />
            </label>
          )}

          <label className="auth-field">
            Email Address
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </label>

          <label className="auth-field">
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          {mode === 'register' && (
            <label className="auth-field">
              Confirm Password
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Confirm your password"
                autoComplete="new-password"
                required
              />
            </label>
          )}

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          {success && (
            <p className="auth-success" role="status">
              {success}
            </p>
          )}

          <button
            type="submit"
            className="auth-submit-button"
            disabled={loading}
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
                  </form>

          <div className="auth-divider">
            <span>OR CONTINUE WITH</span>
          </div>

          <div className="google-login-container">
            <GoogleLogin
              onSuccess={async (credentialResponse) => {
                if (!credentialResponse.credential) {
                  setError('Google did not provide a valid credential.')
                  return
                }

                try {
                  setError('')
                  setLoading(true)

                  const result = await googleLoginUser(
  credentialResponse.credential,
  becomeContributor
)

                  if (!result.success || !result.user) {
                    setError(result.message || 'Google login failed.')
                    return
                  }

                  onAuthSuccess(result.user)
                  onClose()
                } catch {
                  setError('Unable to connect to the server.')
                } finally {
                  setLoading(false)
                }
              }}
              onError={() => {
                setError('Google sign-in was unsuccessful.')
              }}
              text="continue_with"
              shape="rectangular"
              width="100%"
            />
          </div>

          <div className="auth-security-note">
          <ShieldCheck size={17} />
          <span>Your account is protected with password hashing.</span>
        </div>
      </div>
    </div>
  )
}

export default AuthModal
