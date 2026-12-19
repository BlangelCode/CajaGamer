import { neon } from '@neondatabase/serverless';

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

export function extractAppId(input) {
  const text = String(input || '').trim();
  if (/^\d+$/.test(text)) return text;
  const match = text.match(/\/app\/(\d+)/);
  return match?.[1] || null;
}

export function newOrderCode() {
  return `CG-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
}

export function newPin() {
  return newNumericCode(6);
}

export function normalizeGmailAddress(value) {
  const email = String(value || '').trim();
  if (email.length > 254 || !/^[^@\s]+@gmail\.com$/i.test(email)) return null;
  return email.toLowerCase();
}

function newNumericCode(length) {
  const range = 10 ** length;
  const limit = Math.floor(0x100000000 / range) * range;
  const values = new Uint32Array(1);
  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);
  return String(values[0] % range).padStart(length, '0');
}
