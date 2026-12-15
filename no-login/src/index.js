import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createServer } from './server.js';
import { roomsFromEnv } from './rooms.js';
import { keeperFromEnv } from './keeper.js';
import { WIDGET_HTML } from './widget-html.generated.js';

// The Durable Object class wrangler.toml binds as KEEPER.
export { MapKeeper } from './keeper.js';

// No MCP session, by design: every request, including the initialize handshake,
// gets its own server and transport. Cloudflare does not promise that two requests
// reach the same isolate, so a session kept in memory could be missing from the
// very next request, which broke connector setup once. What has to last between
// calls (the maps) is in the shared-map API and the KEEPER objects, never here.
async function handleMcp(request, env) {
  // GET asks for a stream of messages the server starts. Without sessions there are
  // none, and leaving it open made the runtime cancel the request as hung.
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const missing = ['MINDSPARK_APP_URL', 'MINDSPARK_COLLAB_URL', 'KEEPER'].filter(k => !env[k]);
  if (missing.length) {
    return new Response(JSON.stringify({ error: 'Server misconfigured: not set: ' + missing.join(', ') }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
  const mcpServer = createServer({
    appUrl: env.MINDSPARK_APP_URL, widgetHTML: WIDGET_HTML,
    rooms: roomsFromEnv(env), keeper: keeperFromEnv(env),
    allow: rateLimit(env, request.headers.get('CF-Connecting-IP'))
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await mcpServer.connect(transport);
  return transport.handleRequest(request);
}

// Two limits. ChatGPT's users share its servers' addresses, so the limit that
// matters for them is per person, by the anonymous id ChatGPT sends for this
// purpose. A direct caller could send a new id every time, so each address has a
// much higher limit of its own as well.
function rateLimit(env, ip) {
  const ok = async (limiter, key) => !limiter || (await limiter.limit({ key })).success;
  return async subject => (await ok(env.IP_LIMIT, 'ip:' + (ip || 'unknown')))
    && (!subject || await ok(env.USER_LIMIT, 'user:' + subject));
}

function corsHeaders(res) {
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Mcp-Session-Id');
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') return corsHeaders(new Response(null, { status: 204 }));

    if ((url.pathname === '/' && request.method === 'GET')) {
      return corsHeaders(new Response(
        'mindspark-mcp (no-login) is running. MCP endpoint: POST /mcp. No sign-in required: each map is saved in MindSpark and reached by its link.',
        { status: 200, headers: { 'Content-Type': 'text/plain' } }
      ));
    }

    // OpenAI's plugin submission proves you control this domain by asking for a
    // token served as plain text at exactly this path. The dashboard issues it;
    // set it with `npx wrangler secret put OPENAI_APPS_CHALLENGE`. Unset, the
    // path is a 404 like every other .well-known path.
    if (url.pathname === '/.well-known/openai-apps-challenge' && request.method === 'GET' && env.OPENAI_APPS_CHALLENGE) {
      return new Response(String(env.OPENAI_APPS_CHALLENGE).trim(), { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    if (url.pathname.startsWith('/.well-known/')) return corsHeaders(new Response(null, { status: 404 }));

    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/') || (url.pathname === '/' && request.method !== 'GET')) {
      return corsHeaders(await handleMcp(request, env));
    }

    return corsHeaders(new Response('Not found', { status: 404 }));
  }
};
