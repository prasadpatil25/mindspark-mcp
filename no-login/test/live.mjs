// The whole chain against the app's real collaboration Worker, both running on
// this computer under Wrangler: nothing is deployed and no account is used.
// Needs the mindspark repository beside this one (or MINDSPARK_REPO=<path>), so it
// is not part of `npm test`. Run it with `npm run test:live` after changing either.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_dev } from 'wrangler';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail).slice(0, 400) : ''}`); } }

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(process.env.MINDSPARK_REPO || join(here, '..', '..', 'mindspark'), 'worker');
if (!existsSync(join(app, 'oauth-worker.js'))) { console.error('No MindSpark worker at ' + app + '. Set MINDSPARK_REPO.'); process.exit(1); }

const dev = (dir, main) => unstable_dev(join(dir, main), { config: join(dir, 'wrangler.toml'), local: true, persist: false, logLevel: 'error', experimental: { disableExperimentalWarning: true, testMode: false } });
const rooms = await dev(app, 'oauth-worker.js');
const mcp = await dev(here, 'src/index.js');
const roomsUrl = `http://127.0.0.1:${rooms.port}`;
let client;
try {
  client = new Client({ name: 'live-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcp.port}/mcp`)));
  const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { ...r, text: r.content[0].text, map: r.structuredContent }; };

  const made = await call('create_map', { outline: '# Launch\n## Tasks\n- [ ] Landing page\n## Risks\n- Payment approval' });
  check('create_map stores a map in the real room API', !made.isError, made.text);
  const [room, token] = made.map.editUrl.split('#shared=')[1].split(':');
  const api = `${roomsUrl}/api/collab/${room}`;
  const stored = await (await fetch(api)).json();
  check('the room has it, positions included', stored.title === 'Launch' && Object.values(stored.nodes).every(n => Number.isFinite(n.x)), stored);

  // What the app sends when a teammate edits the map.
  const risks = Object.values(stored.nodes).find(n => n.text === 'Risks').id, page = Object.values(stored.nodes).find(n => n.text === 'Landing page').id;
  const edit = await fetch(api, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Edit-Token': token }, body: JSON.stringify({ ops: [{ t: 'node', id: 'mate1', n: { id: 'mate1', text: 'Added by a teammate', parent: risks, x: 10, y: 10 } }] }) });
  check('a teammate can edit it with the same link', edit.ok, edit.status);
  const opened = await call('open_map', { link: made.map.editUrl });
  check('open_map shows the teammate\'s topic', /Added by a teammate/.test(opened.text), opened.text);
  const updated = await call('update_map', { edit_link: made.map.editUrl, edit: [{ id: page, task: 'done' }], add: [{ parent_id: risks, outline: '- App Store review' }] });
  const after = await (await fetch(api)).json();
  check('update_map changes it and keeps the teammate\'s topic', !updated.isError && after.nodes[page].task === 'done' && !!after.nodes.mate1 && Object.values(after.nodes).some(n => n.text === 'App Store review'), updated.text);
  const bad = await call('update_map', { edit_link: made.map.viewUrl + ':wrongkey', title: 'x' });
  check('the real API refuses a wrong key', bad.isError && /does not allow changes/.test(bad.text), bad.text);
  const removed = await call('remove_topics', { edit_link: made.map.editUrl, ids: ['mate1'] });
  check('remove_topics removes it', !removed.isError && !(await (await fetch(api)).json()).nodes.mate1, removed.text);

  // A view link must not be enough to change a map, by any route.
  const ws = new WebSocket(`${api.replace('http', 'ws')}`);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }).then(() => ws.send(JSON.stringify({ t: 'snapshot', map: { title: 'Overwritten', rootId: 'r', nodes: { r: { id: 'r', text: 'Overwritten', parent: null } } } })), () => {});
  await new Promise(r => setTimeout(r, 500));
  try { ws.close(); } catch { /* refused already */ }
  const kept = await (await fetch(api)).json();
  check('someone with only the view link cannot overwrite the map over the live socket', kept.title === 'Launch', kept.title);

  const gone = await call('delete_map', { edit_link: made.map.editUrl });
  check('delete_map empties the room', !gone.isError && !JSON.stringify(await (await fetch(api)).json()).includes('Landing'), gone.text);
} finally {
  if (client) await client.close().catch(() => {});
  await mcp.stop(); await rooms.stop();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
