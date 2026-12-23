/**
 * Cloudflare Pages Functions 共享代理工具
 * 自动随 GitHub main 分支部署至 https://skylight.jlb9182.cc
 */
const DEFAULT_CACHE_SECONDS = 900; // 15 分钟边缘共享缓存

export function corsHeaders(extra) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...(extra || {}),
  };
}

export async function proxyJson(request, upstreamUrl, options) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders() });
  }

  const cacheSeconds = (options && options.cacheSeconds) || DEFAULT_CACHE_SECONDS;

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
