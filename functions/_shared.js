import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const jwksByUrl = new Map();
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export function getDb(env) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL no configurada');
  return neon(env.DATABASE_URL);
}

export async function getAuthenticatedUser(request, env) {
  const authorization = request.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;

  const authBaseUrl = String(env.NEON_AUTH_BASE_URL || '').trim();
  const jwksUrl = String(env.NEON_AUTH_JWKS_URL || '').trim();
  if (!authBaseUrl || !jwksUrl) {
    const error = new Error('Neon Auth no está configurado en el servidor');
    error.status = 503;
    throw error;
  }

  let issuer;
  try {
    issuer = new URL(authBaseUrl).origin;
    new URL(jwksUrl);
  } catch {
    const error = new Error('Las URLs de Neon Auth configuradas no son válidas');
    error.status = 503;
    throw error;
  }

  let jwks = jwksByUrl.get(jwksUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwksUrl));
    jwksByUrl.set(jwksUrl, jwks);
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(match[1], jwks, {
      algorithms: ['EdDSA'],
      issuer,
    }));
  } catch (error) {
    if (error instanceof TypeError || (
      error.code?.startsWith('ERR_JWKS_') && error.code !== 'ERR_JWKS_NO_MATCHING_KEY'
    )) {
      const unavailable = new Error('No se pudo validar la sesión con Neon Auth');
      unavailable.status = 503;
      throw unavailable;
    }
    return null;
  }

  if (
    typeof payload.sub !== 'string'
    || !UUID_PATTERN.test(payload.sub)
  ) return null;

  return {
    id: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.emailVerified === true,
  };
}

export async function cancelOrder(sql, orderCode, pendingOnly = false) {
  return sql`
    WITH cancelled AS (
      UPDATE orders
      SET status = 'cancelled', quota_released = TRUE, updated_at = NOW()
      WHERE order_code = ${orderCode}
        AND status <> 'cancelled'
        AND quota_released = FALSE
        AND (${pendingOnly} = FALSE OR status = 'pending_payment')
      RETURNING gift_quota_date
    ), released AS (
      UPDATE daily_gift_quota AS quota
      SET remaining = LEAST(7, quota.remaining + 1), updated_at = NOW()
      FROM cancelled
      WHERE quota.quota_date = cancelled.gift_quota_date
        AND cancelled.gift_quota_date = (NOW() AT TIME ZONE 'America/Caracas')::date
      RETURNING quota.quota_date
    )
    SELECT gift_quota_date FROM cancelled
  `;
}

export function calculateQuote(priceUsd, rateBs) {
  const price = Number(priceUsd);
  const rate = Number(rateBs);
  if (!Number.isFinite(price) || price < 0) throw new Error('Precio USD inválido');
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Tasa Bs inválida');
  const fixedFeeBs = price < 3 ? 1000 : 0;
  const totalUsd = price < 3 ? price : price * 1.15;
  const gameInBs = totalUsd * rate;
  return {
    price_usd: price,
    total_usd: Number(totalUsd.toFixed(2)),
    fixed_fee_bs: fixedFeeBs,
    total_bs: Number((gameInBs + fixedFeeBs).toFixed(2)),
  };
}

export function extractExchangeRate(rateData) {
  if (rateData?.success === false) {
    throw new Error('La fuente de tasa informó un error');
  }

  const providerData = rateData?.data;
  const bestRate = Number(providerData?.best?.buy_rate);
  const binanceRate = Number(providerData?.binance?.buy_rate);
  const bybitRate = Number(providerData?.bybit?.buy_rate);
  const candidates = [
    { rate: bestRate, source: providerData?.best?.source || 'best' },
    { rate: binanceRate, source: 'binance' },
    { rate: bybitRate, source: 'bybit' },
  ];
  const selected = candidates.find(({ rate }) => Number.isFinite(rate) && rate > 0);

  if (rateData?.success === true && selected) {
    return {
      rate_bs: selected.rate,
      source: `usdt.com.ve (${selected.source})`,
      attribution_url: 'https://www.usdt.com.ve',
      license: 'CC-BY-4.0',
      license_url: 'https://creativecommons.org/licenses/by/4.0/',
      captured_at: providerData.captured_at || null,
    };
  }

  const legacyRate = Number(rateData?.rate_bs ?? rateData?.rate ?? rateData?.USD_BS ?? rateData?.usd_bs);
  if (Number.isFinite(legacyRate) && legacyRate > 0) {
    return { rate_bs: legacyRate, source: null };
  }

  throw new Error('La respuesta de la fuente no contiene una tasa Bs/USD válida');
}

export async function getCurrentExchangeRate(env) {
  const override = String(env.EXCHANGE_RATE_OVERRIDE || '').trim();
  if (override) {
    const rate = Number(override);
    if (!Number.isFinite(rate) || rate <= 0) {
      const error = new Error('EXCHANGE_RATE_OVERRIDE debe ser una tasa Bs/USD válida');
      error.status = 503;
      throw error;
    }
    return { rate_bs: rate, source: 'override' };
  }

  const rateApiUrl = env.EXCHANGE_RATE_API_URL || 'https://www.usdt.com.ve/api/v1/rates/current';
  const response = await fetch(rateApiUrl);
  if (!response.ok) throw new Error('Fuente de tasa no disponible');
  return extractExchangeRate(await response.json());
}

export function hasRateChanged(lockedRate, currentRate) {
  const locked = Number(lockedRate);
  const current = Number(currentRate);
  if (!Number.isFinite(locked) || locked <= 0 || !Number.isFinite(current) || current <= 0) {
    throw new Error('No se puede comparar una tasa Bs/USD inválida');
  }
  return Math.round(locked * 10_000) !== Math.round(current * 10_000);
}

export function extractAppId(input) {
  const text = String(input || '').trim();
  if (/^\d+$/.test(text)) return text;
  const match = text.match(/\/app\/(\d+)/);
  return match?.[1] || null;
}

export function newOrderCode() {
  return `CG-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
}

export function normalizeGmailAddress(value) {
  const email = String(value || '').trim();
  if (email.length > 254 || !/^[^@\s]+@gmail\.com$/i.test(email)) return null;
  return email.toLowerCase();
}

