/**
 * 霞光（Afterglow）Cloudflare Workers 入口（静态资源 + 国内高速边缘反代 + 国内气象源）
 * 配合根目录 wrangler.jsonc 通过 `npx wrangler deploy` 一键部署。
 */

const ROUTES = {
  '/om-weather': 'https://api.open-meteo.com/v1/forecast',
  '/om-air': 'https://air-quality-api.open-meteo.com/v1/air-quality',
  '/om-geo': 'https://geocoding-api.open-meteo.com/v1/search',
  '/wttr': 'https://wttr.in',
  '/rv-api': 'https://api.rainviewer.com',
};

const CACHE_SECONDS = 900; // 15 分钟边缘共享缓存

function corsHeaders(extra) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...(extra || {}),
  };
}

async function proxyUpstream(upstreamUrl, cacheSeconds) {
  try {
    const upstreamRes = await fetch(upstreamUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AfterglowEdgeProxy/1.0)',
        Accept: 'application/json, text/plain, */*',
      },
      cf: {
        cacheEverything: true,
        cacheTtl: cacheSeconds,
      },
    });

    const body = await upstreamRes.arrayBuffer();
    const contentType =
      upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8';

    return new Response(body, {
      status: upstreamRes.status,
      headers: corsHeaders({
        'Content-Type': contentType,
        'Cache-Control': `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`,
      }),
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: 'Upstream fetch failed',
        message: String(err && err.message ? err.message : err),
      }),
      {
        status: 502,
        headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
      }
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. 国内气象源（中国天气 / 小米气象）
    if (url.pathname === '/cn-weather' || url.pathname === '/cn-weather/') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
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
      return proxyUpstream(upstream, CACHE_SECONDS);
    }

    // 2. Open-Meteo / wttr / RainViewer 边缘反代
    const matchedPrefix = Object.keys(ROUTES).find(
      (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)
    );

    if (matchedPrefix) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      if (request.method !== 'GET') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders() });
      }
      const restPath = url.pathname.slice(matchedPrefix.length);
      const upstreamUrl = `${ROUTES[matchedPrefix]}${restPath}${url.search}`;
      const ttl = matchedPrefix === '/rv-api' ? 300 : CACHE_SECONDS;
      return proxyUpstream(upstreamUrl, ttl);
    }

    // 3. 其余全部静态网页与资源交由 Cloudflare Workers Static Assets 托管
    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(
      JSON.stringify({ ok: true, service: 'afterglow-edge-proxy', routes: [...Object.keys(ROUTES), '/cn-weather'] }),
      { status: 200, headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }) }
    );
  },
};
