import { handleMeteoraDbcRoute, type MeteoraDbcEnv } from './meteora-dbc-route';

type Env = MeteoraDbcEnv & {
  ASSETS: { fetch(request: Request): Promise<Response> };
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const apiResponse = await handleMeteoraDbcRoute(request, env);
    if (apiResponse) return apiResponse;

    // API requests never fall through to the SPA document.
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ ok: false, error: 'API route not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
