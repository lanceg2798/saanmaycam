
const API_URL = '/api/auth'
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
export type AuthUser = {
  id: string
  full_name: string
  email: string
  role: 'public' | 'contributor' | 'verifier' | 'regional_admin' | 'super_admin'
}

type AuthResponse = {
  success: boolean
  message: string
  user?: AuthUser
}

export async function registerUser(
  full_name: string,
  email: string,
  password: string,
  becomeContributor = false
): Promise<AuthResponse> {
  const csrfToken = await getCsrfToken()

  const response = await fetch(`${API_URL}/register`, {
    method: 'POST',
    credentials: 'include',
   headers: {
  'Content-Type': 'application/json',
  'X-CSRF-Token': csrfToken,
},
    body: JSON.stringify({
  full_name,
  email,
  password,
  become_contributor: becomeContributor,
}),
  })

  return response.json()
}

export async function loginUser(
  email: string,
  password: string,
  becomeContributor = false
): Promise<AuthResponse> {
  const csrfToken = await getCsrfToken()

const response = await fetch(`${API_URL}/login`, {
  method: 'POST',
  credentials: 'include',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfToken,
  },
  body: JSON.stringify({
  email,
  password,
  become_contributor: becomeContributor,
}),
})

  return response.json()
}
export async function googleLoginUser(
  credential: string,
  becomeContributor = false
): Promise<AuthResponse> {
 const csrfToken = await getCsrfToken()

const response = await fetch(`${API_URL}/google`, {
  method: 'POST',
  credentials: 'include',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfToken,
  },
  body: JSON.stringify({
  credential,
  become_contributor: becomeContributor,
}),
})

  return response.json()
}

export async function getCurrentUser(): Promise<AuthResponse> {
  const response = await fetch(`${API_URL}/me`, {
    method: 'GET',
    credentials: 'include',
  })

  return response.json()
}

export async function logoutUser(): Promise<AuthResponse> {
  const csrfToken = await getCsrfToken()

  const response = await fetch(`${API_URL}/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': csrfToken,
    },
  })

  return response.json()
}