import { proxyJson, corsHeaders } from './_proxy.js';

/**
 * 国内气象源边缘转发（中国天气/小米气象，按任意经纬度返回 10-15 日预报 + 逐小时 + AQI/PM2.5）
 * GET /cn-weather?latitude=39.9042&longitude=116.4074
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const lat = Number(url.searchParams.get('latitude'));
  const lng = Number(url.searchParams.get('longitude'));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return new Response(
      JSON.stringify({ error: 'Missing latitude or longitude' }),
      { status: 400, headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }) }
    );
  }

  const upstream =
    `https://weatherapi.market.xiaomi.com/wtr-v3/weather/all` +
    `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&isLocated=true&days=10&appKey=weather20151024&sign=zUFJoAR2ZVrDy1vF3D07` +
    `&romVersion=7.2.16&appVersion=87&alpha=false&isGlobal=false&device=cancro&modDevice=&locale=zh_cn`;

  return proxyJson(context.request, upstream, { cacheSeconds: 900 });
}
