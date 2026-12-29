import { onRequestGet as portfolioGet } from '../functions/api/portfolio';
import { onRequestGet as syncGet, onRequestPut as syncPut } from '../functions/api/sync';
import { onRequestPost as webhookPost } from '../functions/api/webhook/github';
import { jsonResponse, type CockpitEnv } from '../functions/api/_shared';

interface WorkerEnv extends CockpitEnv {
  ASSETS?: {
    fetch: (request: Request) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    const method = request.method.toUpperCase();

    if (pathname === '/api/sync') {
      if (method === 'GET') return syncGet({ request, env });
      if (method === 'PUT') return syncPut({ request, env });
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    if (pathname === '/api/portfolio') {
      if (method === 'GET') return portfolioGet({ request, env });
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    if (pathname === '/api/webhook/github') {
      if (method === 'POST') return webhookPost({ request, env });
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    if (pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
