import { proxyJson } from '../_proxy.js';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const restPath = url.pathname.replace(/^\/rv-api/, '');
  return proxyJson(context.request, `https://api.rainviewer.com${restPath}${url.search}`, {
    cacheSeconds: 300,
  });
}
