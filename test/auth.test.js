import test from 'node:test'
import assert from 'node:assert/strict'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getAuthenticatedUser } from '../functions/_shared.js'
import { onRequestGet as listOrders, onRequestPost as createOrder } from '../functions/api/orders.js'
import { onRequestGet as getOrder } from '../functions/api/orders/[code].js'
import { onRequestPost as sendOrderMessage } from '../functions/api/orders/[code]/messages.js'
import { onRequestPost as createReview } from '../functions/api/reviews.js'

const userId = '00000000-0000-4000-8000-000000000001'
const authEnv = {
  NEON_AUTH_BASE_URL: 'https://auth.example.test',
  NEON_AUTH_JWKS_URL: 'https://auth.example.test/.well-known/jwks.json',
}

test('JWT Neon válido entrega el subject verificado y rechaza otro emisor', async (t) => {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'EdDSA', use: 'sig' }
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [jwk] }))
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'test-key' })
    .setIssuer('https://auth.example.test')
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)

  const user = await getAuthenticatedUser(new Request('https://cajagamer.test', {
    headers: { Authorization: `Bearer ${token}` },
  }), authEnv)
  const wrongIssuer = await new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'test-key' })
    .setIssuer('https://other.example.test')
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)
  const rejected = await getAuthenticatedUser(new Request('https://cajagamer.test', {
    headers: { Authorization: `Bearer ${wrongIssuer}` },
  }), authEnv)

  assert.deepEqual(user, { id: userId, email: null, emailVerified: false })
  assert.equal(rejected, null)
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('rechaza solicitudes sin sesión en todas las rutas de órdenes y reseñas', async () => {
  const context = (url, method = 'GET') => ({
    request: new Request(url, { method }),
    env: {},
    params: { code: 'CG-0123456789AB' },
  })

  const responses = await Promise.all([
    listOrders(context('https://cajagamer.test/api/orders')),
    createOrder(context('https://cajagamer.test/api/orders', 'POST')),
    getOrder(context('https://cajagamer.test/api/orders/CG-0123456789AB')),
    sendOrderMessage(context('https://cajagamer.test/api/orders/CG-0123456789AB/messages', 'POST')),
    createReview(context('https://cajagamer.test/api/reviews', 'POST')),
  ])

  assert.deepEqual(responses.map((response) => response.status), [401, 401, 401, 401, 401])
})

test('informa si la verificación está sin configurar en Pages', async () => {
  const request = new Request('https://cajagamer.test/api/orders', {
    headers: { Authorization: 'Bearer test-token' },
  })

  await assert.rejects(getAuthenticatedUser(request, {}), {
    message: 'Neon Auth no está configurado en el servidor',
    status: 503,
  })
})
