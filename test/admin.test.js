import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequest as onAdminRequest } from '../functions/api/admin/orders.js'

function request(body, authorization = 'Bearer test-password') {
  return new Request('https://cajagamer.test/api/admin/orders', {
    method: 'PATCH',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

test('rechaza cambios a estados no permitidos antes de acceder a la base', async () => {
  const response = await onAdminRequest({
    request: request({ order_code: 'CG-TEST', status: 'qa_invalid_status' }),
    env: { ADMIN_PASSWORD: 'test-password' },
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Estado de orden no permitido' })
})

test('rechaza un mensaje administrativo vacío o demasiado largo', async () => {
  const emptyResponse = await onAdminRequest({
    request: request({ order_code: 'CG-TEST', message: '  ' }),
    env: { ADMIN_PASSWORD: 'test-password' },
  })
  const longResponse = await onAdminRequest({
    request: request({ order_code: 'CG-TEST', message: 'x'.repeat(2001) }),
    env: { ADMIN_PASSWORD: 'test-password' },
  })

  assert.equal(emptyResponse.status, 400)
  assert.equal(longResponse.status, 400)
})

test('exige autenticación administrativa', async () => {
  const response = await onAdminRequest({
    request: request({ order_code: 'CG-TEST', status: 'paid' }, 'Bearer incorrecta'),
    env: { ADMIN_PASSWORD: 'test-password' },
  })

  assert.equal(response.status, 401)
})

