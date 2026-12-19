import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateQuote,
  extractExchangeRate,
  extractAppId,
  getCurrentExchangeRate,
  hasRateChanged,
  newPin,
  normalizeGmailAddress,
} from '../functions/_shared.js'
import { onRequestGet } from '../functions/api/quote.js'
import { onRequestGet as onSearchRequestGet } from '../functions/api/search.js'

test('rechaza búsquedas fuera de longitud antes de llamar a Steam', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch')

  const shortResponse = await onSearchRequestGet({
    request: new Request('https://cajagamer.test/api/search?q=a'),
    env: {},
  })
  const longResponse = await onSearchRequestGet({
    request: new Request(`https://cajagamer.test/api/search?q=${'a'.repeat(81)}`),
    env: {},
  })

  assert.equal(shortResponse.status, 400)
  assert.equal(longResponse.status, 400)
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('busca títulos en español para Venezuela y devuelve solo juegos con precio', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(String(input))
    assert.equal(url.origin, 'https://store.steampowered.com')
    assert.equal(url.pathname, '/api/storesearch/')
    assert.equal(url.searchParams.get('term'), 'Portal')
    assert.equal(url.searchParams.get('l'), 'spanish')
    assert.equal(url.searchParams.get('cc'), 've')
    return Response.json({
      items: [
        {
          type: 'app',
          id: 620,
          name: 'Portal 2',
          tiny_image: 'https://example.test/portal-2.jpg',
          price: { currency: 'USD', final: 113 },
        },
        { type: 'app', id: 601360, name: 'Portal: Revolution', price: undefined },
        {
          type: 'bundle',
          id: 100,
          name: 'Portal Bundle',
          price: { final: 500, final_formatted: '$5.00' },
        },
      ],
    })
  })

  const response = await onSearchRequestGet({
    request: new Request('https://cajagamer.test/api/search?q=Portal'),
    env: {},
  })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(fetchMock.mock.callCount(), 1)
  assert.deepEqual(body.items, [{
    id: '620',
    name: 'Portal 2',
    image_url: 'https://example.test/portal-2.jpg',
    price_label: new Intl.NumberFormat('es-VE', {
      style: 'currency',
      currency: 'USD',
    }).format(1.13),
  }])
})

test('aplica tarifa fija de 1000 Bs para juegos menores de USD 3', () => {
  assert.deepEqual(calculateQuote(2.50, 50), {
    price_usd: 2.5,
    total_usd: 2.5,
    fixed_fee_bs: 1000,
    total_bs: 1125,
  })
})

test('aplica 15 por ciento desde USD 3', () => {
  assert.deepEqual(calculateQuote(3, 50), {
    price_usd: 3,
    total_usd: 3.45,
    fixed_fee_bs: 0,
    total_bs: 172.5,
  })
})

test('lee tasa, fuente, licencia y fecha desde el formato de usdt.com.ve', () => {
  const result = extractExchangeRate({
    success: true,
    data: {
      best: { source: 'binance', buy_rate: 338.50 },
      binance: { buy_rate: 338.50 },
      bybit: { buy_rate: 339.10 },
      captured_at: '2026-04-09T18:42:00.000Z',
    },
    meta: { source: 'usdt.com.ve', license: 'CC-BY-4.0' },
  })

  assert.deepEqual(result, {
    rate_bs: 338.5,
    source: 'usdt.com.ve (binance)',
    attribution_url: 'https://www.usdt.com.ve',
    license: 'CC-BY-4.0',
    license_url: 'https://creativecommons.org/licenses/by/4.0/',
    captured_at: '2026-04-09T18:42:00.000Z',
  })
})

test('usa la mejor tasa alternativa si best no trae un valor utilizable', () => {
  assert.equal(extractExchangeRate({
    success: true,
    data: {
      best: { source: 'binance', buy_rate: null },
      binance: { buy_rate: 12 },
      bybit: { buy_rate: 13 },
    },
  }).rate_bs, 12)
})

test('rechaza respuestas de tasa fallidas o sin tasa positiva', () => {
  assert.throws(() => extractExchangeRate({ success: false }), /informó un error/)
  assert.throws(() => extractExchangeRate({ success: true, data: { best: { buy_rate: 0 } } }), /no contiene/)
})

test('usa el override configurado al consultar la tasa vigente', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch')
  const result = await getCurrentExchangeRate({ EXCHANGE_RATE_OVERRIDE: '123.4567' })

  assert.deepEqual(result, { rate_bs: 123.4567, source: 'override' })
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('rechaza un override inválido sin consultar el proveedor', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch')

  await assert.rejects(
    getCurrentExchangeRate({ EXCHANGE_RATE_OVERRIDE: '0' }),
    /EXCHANGE_RATE_OVERRIDE debe ser una tasa Bs\/USD válida/,
  )
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('compara tasas con la precisión congelada en la orden', () => {
  assert.equal(hasRateChanged('338.5000', 338.5), false)
  assert.equal(hasRateChanged('338.5000', 338.5001), true)
  assert.throws(() => hasRateChanged('0', 338.5), /tasa Bs\/USD inválida/)
})

test('endpoint de cotización usa usdt.com.ve por defecto y devuelve atribución', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input) => {
    const url = String(input)
    if (url.includes('store.steampowered.com')) {
      return Response.json({
        730: {
          success: true,
          data: {
            name: 'Test Game',
            header_image: 'https://example.com/image.jpg',
            price_overview: { final: 500 },
          },
        },
      })
    }
    assert.equal(url, 'https://www.usdt.com.ve/api/v1/rates/current')
    return Response.json({
      success: true,
      data: { best: { source: 'binance', buy_rate: 338.5 } },
    })
  })

  const response = await onRequestGet({
    request: new Request('https://cajagamer.test/api/quote?app=730'),
    env: {},
  })
  const body = await response.json()

  assert.equal(fetchMock.mock.callCount(), 2)
  assert.equal(response.status, 200)
  assert.equal(body.rate_bs, 338.5)
  assert.equal(body.rate_source, 'usdt.com.ve (binance)')
  assert.equal(body.rate_attribution.license, 'CC-BY-4.0')
  assert.equal(body.rate_attribution.captured_at, null)
})

test('cotización devuelve 503 si el override de tasa no es válido', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input) => {
    if (String(input).includes('store.steampowered.com')) {
      return Response.json({
        730: {
          success: true,
          data: { name: 'Test Game', price_overview: { final: 500 } },
        },
      })
    }
    throw new Error('No debe consultar el proveedor con override inválido')
  })

  const response = await onRequestGet({
    request: new Request('https://cajagamer.test/api/quote?app=730'),
    env: { EXCHANGE_RATE_OVERRIDE: '0' },
  })

  assert.equal(response.status, 503)
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('extrae AppID de URL y acepta AppID directo', () => {
  assert.equal(extractAppId('730'), '730')
  assert.equal(extractAppId('https://store.steampowered.com/app/730/Counter_Strike_2'), '730')
})

test('normaliza Gmail y rechaza direcciones de otros dominios', () => {
  assert.equal(normalizeGmailAddress('Player.Name+gift@GMAIL.com'), 'player.name+gift@gmail.com')
  assert.equal(normalizeGmailAddress('player@example.com'), null)
  assert.equal(normalizeGmailAddress('not-an-email'), null)
})

test('genera PIN de seis dígitos', () => {
  assert.match(newPin(), /^\d{6}$/)
})
