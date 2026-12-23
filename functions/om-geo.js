import { proxyJson } from './_proxy.js';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  return proxyJson(
    context.request,
    `https://geocoding-api.open-meteo.com/v1/search${url.search}`
  );
}
