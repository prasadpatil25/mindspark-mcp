// Stand-ins for what the server talks to, for offline tests.
//
// fakeRooms follows worker/collab-http.js in the app's repository for a room
// without an access list: the first PUT sets the edit token, writes need it,
// anyone can read, and PATCH merges topic by topic. `locked` is a room whose owner
// signed in and limited it. test/live.mjs runs the same flow against the real one.
export function fakeRooms() {
  const rooms = new Map(), log = [];
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  async function fetch(req) {
    const room = decodeURIComponent(new URL(req.url).pathname.split('/api/collab/')[1]);
    const r = rooms.get(room), token = req.headers.get('X-Edit-Token');
    log.push(req.method);
    if (fetch.down) throw new Error('connection refused');
    if (r && r.locked) return json(401, { error: 'sign in required' });
    if (req.method === 'GET') return r ? json(200, r.map) : json(404, { error: 'not found' });
    if (r ? token !== r.token : req.method !== 'PUT') return json(401, { error: 'no edit access' });
    const body = await req.json();
    if (req.method === 'PUT') { rooms.set(room, { token: token, map: body }); return json(200, { ok: true }); }
    for (const op of body.ops) {
      if (op.t === 'node') r.map.nodes[op.id] = op.n;
      else if (op.t === 'del') delete r.map.nodes[op.id];
      else r.map[op.k] = op.v;
    }
    return json(200, { ok: true, map: r.map });
  }
  return { fetch, rooms, log };
}

// Durable Object storage and namespace, enough for MapKeeper.
export function fakeKeepers(MapKeeper, env) {
  const all = new Map();
  return {
    all,
    idFromName: name => name,
    get(name) {
      if (!all.has(name)) {
        const data = new Map(), o = { data, alarm: null };
        const storage = {
          get: async k => structuredClone(data.get(k)), put: async (k, v) => { data.set(k, structuredClone(v)); },
          deleteAll: async () => data.clear(), setAlarm: async t => { o.alarm = t; }, deleteAlarm: async () => { o.alarm = null; }
        };
        o.object = new MapKeeper({ storage }, env);
        all.set(name, o);
      }
      return { fetch: req => all.get(name).object.fetch(req) };
    }
  };
}

export function fakeEnv(MapKeeper, extra = {}) {
  const app = fakeRooms();
  const env = { MINDSPARK_APP_URL: 'https://mindspark.example.com', MINDSPARK_COLLAB_URL: 'https://rooms.example.com', COLLAB_API: { fetch: app.fetch }, ...extra };
  env.KEEPER = fakeKeepers(MapKeeper, env);
  return { env, app };
}
