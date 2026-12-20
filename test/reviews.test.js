import test from 'node:test'
import assert from 'node:assert/strict'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { onRequestPost } from '../functions/api/reviews.js'

async function authenticatedSession(t) {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const host = `${crypto.randomUUID()}.auth.example.test`
  const issuer = `https://${host}`
  const jwk = { ...(await exportJWK(publicKey)), kid: 'reviews-test', alg: 'EdDSA', use: 'sig' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [jwk] }))
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'reviews-test' })
    .setIssuer(issuer)
    .setSubject('00000000-0000-4000-8000-000000000001')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)

  return {
    authorization: `Bearer ${token}`,
    env: {
      NEON_AUTH_BASE_URL: issuer,
      NEON_AUTH_JWKS_URL: `${issuer}/.well-known/jwks.json`,
    },
  }
}

function request(body, authorization) {
  return new Request('https://cajagamer.test/api/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authorization },
    body: JSON.stringify(body),
  })
}

test('rechaza un código de orden inválido sin consultar la base', async (t) => {
  const session = await authenticatedSession(t)
  const response = await onRequestPost({
    request: request({ order_code: 'NO-EXISTE', rating: 5, review_text: 'Muy buen servicio' }, session.authorization),
    env: session.env,
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Ingresa un código de orden válido' })
})

test('rechaza calificaciones fuera del rango de una a cinco estrellas', async (t) => {
  const session = await authenticatedSession(t)
  const response = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 6, review_text: 'Muy buen servicio' }, session.authorization),
    env: session.env,
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'La calificación debe ser de 1 a 5 estrellas' })
})

test('rechaza texto vacío y opiniones mayores de mil caracteres', async (t) => {
  const session = await authenticatedSession(t)
  const emptyResponse = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 5, review_text: '  ' }, session.authorization),
    env: session.env,
  })
  const longResponse = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 5, review_text: 'x'.repeat(1001) }, session.authorization),
    env: session.env,
  })

  assert.equal(emptyResponse.status, 400)
  assert.equal(longResponse.status, 400)
})
