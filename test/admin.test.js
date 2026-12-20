import test from 'node:test'
import assert from 'node:assert/strict'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { onRequest as onAdminRequest } from '../functions/api/admin/orders.js'

const adminEmail = 'blangel.code@gmail.com'

async function authenticatedContext(t, body, email = adminEmail, emailVerified = true) {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const issuer = `https://${crypto.randomUUID()}.auth.example.test`
  const jwksUrl = `${issuer}/.well-known/jwks.json`
  const jwk = { ...(await exportJWK(publicKey)), kid: 'admin-test', alg: 'EdDSA', use: 'sig' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [jwk] }))
  const token = await new SignJWT({ email, emailVerified })
    .setProtectedHeader({ alg: 'EdDSA', kid: 'admin-test' })
    .setIssuer(issuer)
    .setSubject('00000000-0000-4000-8000-000000000001')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)

  return {
    request: new Request('https://cajagamer.test/api/admin/orders', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }),
    env: {
      DATABASE_URL: 'postgres://test:test@localhost/cajagamer',
      NEON_AUTH_BASE_URL: issuer,
      NEON_AUTH_JWKS_URL: jwksUrl,
    },
  }
}

test('rechaza cambios a estados no permitidos antes de acceder a la base', async (t) => {
  const context = await authenticatedContext(t, {
    order_code: 'CG-TEST',
    status: 'qa_invalid_status',
  })
  const response = await onAdminRequest(context)

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Estado de orden no permitido' })
})

test('rechaza un mensaje administrativo vacío o demasiado largo', async (t) => {
  const emptyContext = await authenticatedContext(t, { order_code: 'CG-TEST', message: '  ' })
  const emptyResponse = await onAdminRequest(emptyContext)
  const longContext = await authenticatedContext(t, {
    order_code: 'CG-TEST',
    message: 'x'.repeat(2001),
  })
  const longResponse = await onAdminRequest(longContext)

  assert.equal(emptyResponse.status, 400)
  assert.equal(longResponse.status, 400)
})

test('exige sesión y limita administración al correo verificado autorizado', async (t) => {
  const unauthenticated = await onAdminRequest({
    request: new Request('https://cajagamer.test/api/admin/orders', { method: 'GET' }),
    env: {},
  })
  const otherAccount = await onAdminRequest(await authenticatedContext(
    t,
    {},
    'other@example.com',
  ))
  const unverifiedAccount = await onAdminRequest(await authenticatedContext(
    t,
    {},
    adminEmail,
    false,
  ))

  assert.equal(unauthenticated.status, 401)
  assert.equal(otherAccount.status, 403)
  assert.equal(unverifiedAccount.status, 403)
})
