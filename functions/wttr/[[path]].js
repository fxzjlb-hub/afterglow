import { proxyJson } from '../_proxy.js';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const restPath = url.pathname.replace(/^\/wttr/, '');
  return proxyJson(context.request, `https://wttr.in${restPath}${url.search}`);
}
