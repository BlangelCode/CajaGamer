import { calculateQuote, extractAppId, extractExchangeRate, json } from '../_shared.js';

const DEFAULT_RATE_API_URL = 'https://www.usdt.com.ve/api/v1/rates/current';

export async function onRequestGet(context) {
  try {
    const { searchParams } = new URL(context.request.url);
    const appId = extractAppId(searchParams.get('app') || searchParams.get('url') || searchParams.get('appid'));
    if (!appId) return json({ error: 'Proporciona AppID o URL válida de Steam' }, 400);

    const steamUrl = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&cc=ve&l=spanish`;
    const steamResponse = await fetch(steamUrl);
    if (!steamResponse.ok) throw new Error('Steam no respondió');
    const steamData = await steamResponse.json();
    const app = steamData?.[appId]?.data;
    if (!steamData?.[appId]?.success || !app) return json({ error: 'Juego no encontrado en Steam Venezuela' }, 404);

    let priceUsd = app.price_overview?.final ? app.price_overview.final / 100 : null;
    if (priceUsd == null) return json({ error: 'El juego no tiene precio público disponible' }, 404);

    const configuredOverride = String(context.env.EXCHANGE_RATE_OVERRIDE || '').trim();
    let rateBs;
    let rateSource;
    let rateAttribution = null;
    if (configuredOverride) {
      rateBs = Number(configuredOverride);
      if (!Number.isFinite(rateBs) || rateBs <= 0) {
        return json({ error: 'EXCHANGE_RATE_OVERRIDE debe ser una tasa Bs/USD válida' }, 503);
      }
      rateSource = 'override';
    } else {
      const rateApiUrl = context.env.EXCHANGE_RATE_API_URL || DEFAULT_RATE_API_URL;
      const rateResponse = await fetch(rateApiUrl);
      if (!rateResponse.ok) throw new Error('Fuente de tasa no disponible');
      const rateData = await rateResponse.json();
      const parsedRate = extractExchangeRate(rateData);
      rateBs = parsedRate.rate_bs;
      rateSource = context.env.EXCHANGE_RATE_API_SOURCE || parsedRate.source || 'api';
      if (parsedRate.attribution_url) {
        rateAttribution = {
          url: parsedRate.attribution_url,
          license: parsedRate.license,
          license_url: parsedRate.license_url,
          captured_at: parsedRate.captured_at,
        };
      }
    }
    if (!Number.isFinite(rateBs) || rateBs <= 0) return json({ error: 'No hay una tasa vigente configurada' }, 503);

    const quote = calculateQuote(priceUsd, rateBs);
    return json({
      app_id: appId,
      game_title: app.name,
      header_image: app.header_image,
      rate_bs: Number(rateBs),
      rate_source: rateSource,
      rate_attribution: rateAttribution,
      expires_in_seconds: 1200,
      ...quote,
    });
  } catch (error) {
    return json({ error: error.message || 'Error al cotizar' }, 502);
  }
}
