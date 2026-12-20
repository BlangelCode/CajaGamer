import { createAuthClient } from '@neon/neon-js/auth'

const authUrl = import.meta.env.VITE_NEON_AUTH_URL

export const authConfigurationError = authUrl
  ? ''
  : 'Falta configurar VITE_NEON_AUTH_URL para conectar con Neon Auth.'

export const authClient = authUrl ? createAuthClient(authUrl) : null

export async function getAuthorizationHeaders() {
  if (!authClient) throw new Error(authConfigurationError)

  const { data, error } = await authClient.getSession()
  if (error) throw new Error(error.message || 'No se pudo recuperar la sesión')
  const session = data?.session
  if (!session) return null

  const token = session.token || session.access_token
  if (typeof token !== 'string' || !token) {
    throw new Error('Neon Auth no devolvió un token de sesión válido.')
  }
  return { Authorization: `Bearer ${token}` }
}
