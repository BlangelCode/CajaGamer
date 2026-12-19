import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequestPost } from '../functions/api/reviews.js'

function request(body) {
  return new Request('https://cajagamer.test/api/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('rechaza un código de orden inválido sin consultar la base', async () => {
  const response = await onRequestPost({
    request: request({ order_code: 'NO-EXISTE', rating: 5, review_text: 'Muy buen servicio' }),
    env: {},
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Ingresa un código de orden válido' })
})

test('rechaza calificaciones fuera del rango de una a cinco estrellas', async () => {
  const response = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 6, review_text: 'Muy buen servicio' }),
    env: {},
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'La calificación debe ser de 1 a 5 estrellas' })
})

test('rechaza texto vacío y opiniones mayores de mil caracteres', async () => {
  const emptyResponse = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 5, review_text: '  ' }),
    env: {},
  })
  const longResponse = await onRequestPost({
    request: request({ order_code: 'CG-123456ABCDEF', rating: 5, review_text: 'x'.repeat(1001) }),
    env: {},
  })

  assert.equal(emptyResponse.status, 400)
  assert.equal(longResponse.status, 400)
})
