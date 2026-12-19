import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateQuote,
  extractExchangeRate,
  extractAppId,
  newPin,
  normalizeGmailAddress,
} from '../functions/_shared.js'
import { onRequestGet } from '../functions/api/quote.js'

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
