/**
 * 霞光（Afterglow）国内高速边缘反代脚本（方案 2）
 *
 * 适用平台：
 *  - Cloudflare Workers（绑定自定义域名，勿使用默认 *.workers.dev）
 *  - 腾讯云 EdgeOne Pages Functions / Deno Deploy / 兼容 Web Fetch API 的边缘节点
 *
 * 启用方式：
 *  1. 部署本脚本并绑定域名（如 https://api-proxy.yourdomain.com）
 *  2. 在 js/config.js 中设置 apiProxyBase: 'https://api-proxy.yourdomain.com'
 *     或直接在浏览器地址栏附加 ?proxy=https://api-proxy.yourdomain.com 即可立即生效。
 */

const ROUTES = {
  '/om-weather': 'https://api.open-meteo.com/v1/forecast',
  '/om-air': 'https://air-quality-api.open-meteo.com/v1/air-quality',
  '/om-geo': 'https://geocoding-api.open-meteo.com/v1/search',
  '/cn-weather': 'https://weatherapi.market.xiaomi.com/wtr-v3/weather/all',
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

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405, headers: corsHeaders() });
    }

    const url = new URL(request.url);
    const matchedPrefix = Object.keys(ROUTES).find(
      (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)
    );

    if (!matchedPrefix) {
      return new Response(
        JSON.stringify({ ok: true, service: 'afterglow-edge-proxy', routes: Object.keys(ROUTES) }),
        { status: 200, headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }) }
      );
    }

    const restPath = url.pathname.slice(matchedPrefix.length);
    const upstreamUrl = `${ROUTES[matchedPrefix]}${restPath}${url.search}`;

    try {
      const upstreamRes = await fetch(upstreamUrl, {
        headers: {
          'User-Agent': 'AfterglowEdgeProxy/1.0',
          Accept: 'application/json',
        },
        cf: {
          cacheEverything: true,
          cacheTtl: CACHE_SECONDS,
        },
      });

      const body = await upstreamRes.arrayBuffer();
      const contentType = upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8';

      return new Response(body, {
        status: upstreamRes.status,
        headers: corsHeaders({
          'Content-Type': contentType,
          'Cache-Control': `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
        }),
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'Upstream fetch failed', message: String(err && err.message ? err.message : err) }),
        { status: 502, headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }) }
      );
    }
  },
};
