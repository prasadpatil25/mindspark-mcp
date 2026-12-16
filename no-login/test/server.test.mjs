// The MCP protocol end of the server, with the room API replaced by a stand-in.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import { MapKeeper, keeperFromEnv } from '../src/keeper.js';
import { roomsFromEnv, secret } from '../src/rooms.js';
import { WIDGET_HTML } from '../src/widget-html.generated.js';
import { fakeEnv } from './fake-app.mjs';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail).slice(0, 400) : ''}`); } }
console.warn = console.error = () => {};      // the failures below are deliberate

const { env, app } = fakeEnv(MapKeeper);
const subjects = []; let allowed = true;
const options = { appUrl: env.MINDSPARK_APP_URL, widgetHTML: WIDGET_HTML, rooms: roomsFromEnv(env), keeper: keeperFromEnv(env), allow: async s => { subjects.push(s); return allowed; } };

console.log('=== createServer needs all of its parts ===');
for (const k of ['appUrl', 'widgetHTML', 'rooms', 'keeper'])
  check(`throws without ${k}`, (() => { try { createServer({ ...options, [k]: undefined }); return false; } catch (e) { return e.message.includes(k); } })());

console.log('\n=== Link secrets ===');
{
  const many = Array.from({ length: 2000 }, () => secret('m', 22));
  check('always the prefix and 22 letters or digits, never repeated', many.every(s => /^m[A-Za-z0-9]{22}$/.test(s)) && new Set(many).size === many.length);
  check('every character of the alphabet is used', new Set(many.map(s => s.slice(1)).join('')).size === 56, new Set(many.join('')).size);
}

const server = createServer(options);
const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: 'test-client', version: '1.0.0' });
await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
const call = async (name, args, _meta) => { const r = await client.callTool({ name, arguments: args, _meta }); return { ...r, text: r.content[0].text, map: r.structuredContent }; };
const idOf = (map, text) => Object.keys(map.nodes).find(id => map.nodes[id].text === text);

// OpenAI's review compares these with what each tool does, so they are pinned.
console.log('\n=== Tools and their review metadata ===');
{
  const tools = Object.fromEntries((await client.listTools()).tools.map(t => [t.name, t]));
  const hints = n => { const a = tools[n].annotations; return [a.readOnlyHint, a.destructiveHint, a.openWorldHint].join(); };
  check('the five tools', Object.keys(tools).join() === 'create_map,open_map,update_map,remove_topics,delete_map', Object.keys(tools));
  check('open_map only reads', hints('open_map') === 'true,false,false');
  check('create_map and update_map write, and delete nothing', hints('create_map') === 'false,false,true' && hints('update_map') === 'false,false,true');
  check('remove_topics and delete_map are destructive', hints('remove_topics') === 'false,true,true' && hints('delete_map') === 'false,true,true');
  check('each description says when to use the tool', Object.values(tools).every(t => /^Use this (only )?when/.test(t.description)));
  check('each says it needs no sign-in', Object.values(tools).every(t => t._meta.securitySchemes[0].type === 'noauth'));
  check('every tool but delete_map shows the map', Object.values(tools).every(t => (t._meta['openai/outputTemplate'] === 'ui://widget/mindmap-v2.html') === (t.name !== 'delete_map')));
  const head = client.getInstructions().slice(0, 512);
  check('the first 512 characters of the instructions name every tool and both links', Object.keys(tools).every(n => head.includes(n)) && /edit link/.test(head) && /view link/.test(head), head);
  const first = await client.readResource({ uri: 'ui://widget/mindmap.html' });
  check('the view is still served at its first address', first.contents[0].uri === 'ui://widget/mindmap.html' && first.contents[0].text.length > 0);
  check('create_map says when not to use a task', /plain "- " bullets/.test(tools.create_map.inputSchema.properties.outline.description));
  const res = await client.readResource({ uri: 'ui://widget/mindmap-v2.html' });
  check('the widget is served, and may only navigate to the app', res.contents[0].text.includes('function layoutTree') && JSON.stringify(res.contents[0]._meta.ui.csp) === '{"connectDomains":[],"resourceDomains":[],"redirectDomains":["https://mindspark.example.com"]}');
}

console.log('\n=== create_map saves a map and returns its links ===');
let made;
{
  made = await call('create_map', { outline: '# Launch\n## Tasks\n- [ ] Landing page\n- [ ] Demo video\nBudget is 40k\n## Risks\n- Payment approval' });
  check('it worked', !made.isError, made.text);
  const m = /^https:\/\/mindspark\.example\.com\/#shared=([^:]+)(?::(.+))?$/;
  const edit = m.exec(made.map.editUrl), view = m.exec(made.map.viewUrl);
  // app.js opens a link with /^#shared=([^:]+)(?::(.+))?$/ on location.hash
  check('both links have the form the app opens, and only the edit link carries the key', edit && view && edit[1] === view[1] && edit[2].length >= 24 && !view[2], made.map);
  check('the map is in the room, under that key', app.rooms.get(edit[1])?.token === edit[2] && app.rooms.get(edit[1]).map.title === 'Launch');
  check('every stored topic has a position', Object.values(app.rooms.get(edit[1]).map.nodes).every(n => Number.isFinite(n.x) && Number.isFinite(n.y)));
  check('the reply has both links, the outline with ids, and how long it is kept', made.text.includes(made.map.editUrl) && made.text.includes(`- [ ] Landing page  [id: ${idOf(made.map, 'Landing page')}]`) && /90 days/.test(made.text) && made.text.includes('Budget is 40k'), made.text);
  check('its deletion is scheduled', env.KEEPER.all.get(edit[1]).alarm > Date.now());
  const again = await call('create_map', { outline: '# Launch' });
  check('another call makes another map', again.map.id !== made.map.id);
}

console.log('\n=== The map is shared: people change it in MindSpark, ChatGPT sees that and changes it too ===');
{
  const room = app.rooms.get(made.map.id).map, page = idOf(made.map, 'Landing page'), risks = idOf(made.map, 'Risks');
  room.nodes.t1 = { id: 't1', text: 'Added by a teammate', parent: risks, x: 1, y: 2 };
  const opened = await call('open_map', { link: made.map.editUrl });
  check('open_map shows the teammate\'s topic', /Added by a teammate {2}\[id: t1\]/.test(opened.text), opened.text);
  const updated = await call('update_map', { edit_link: made.map.editUrl, edit: [{ id: page, task: 'done' }], add: [{ parent_id: risks, outline: '- App Store review' }] });
  check('update_map reports what it did and the new state', /Task state of "Landing page": todo to done/.test(updated.text) && /1 done, 0 in progress, 1 to do/.test(updated.text), updated.text);
  check('both changes are in the room with the teammate\'s', room.nodes[page].task === 'done' && Object.values(room.nodes).some(n => n.text === 'App Store review') && !!room.nodes.t1);
  app.log.length = 0;
  const same = await call('update_map', { edit_link: made.map.editUrl, edit: [{ id: page, task: 'done' }] });
  check('a change that is already there writes nothing', /Nothing to change/.test(same.text) && app.log.join() === 'GET', app.log);
  const removed = await call('remove_topics', { edit_link: made.map.editUrl, ids: ['t1'] });
  check('remove_topics removes', /Removed "Added by a teammate"/.test(removed.text) && !room.nodes.t1, removed.text);
}

console.log('\n=== What is refused, and how it is explained ===');
{
  const before = JSON.stringify(app.rooms.get(made.map.id).map);
  const refused = async (label, name, args, re) => { const r = await call(name, args); check(label, r.isError === true && re.test(r.text), r.text); };
  const { editUrl, viewUrl } = made.map;
  const view = await call('open_map', { link: viewUrl });
  check('a view link opens the map, without giving away an edit link', !view.isError && !view.map.editUrl && !view.text.includes(editUrl) && /cannot be changed from here/.test(view.text), view.text);
  await refused('a view link cannot change it', 'update_map', { edit_link: viewUrl, title: 'x' }, /view link/);
  await refused('a wrong key cannot change it', 'update_map', { edit_link: viewUrl + ':wrong', title: 'x' }, /does not allow changes/);
  await refused('or delete it', 'delete_map', { edit_link: viewUrl + ':wrong' }, /no longer controls/);
  await refused('one bad id refuses the whole change', 'update_map', { edit_link: editUrl, title: 'x', edit: [{ id: 'nope', text: 'y' }] }, /Nothing was changed/);
  await refused('a link to another site', 'open_map', { link: 'https://evil.example/#shared=' + made.map.id }, /Only maps shared from/);
  await refused('a snapshot link', 'open_map', { link: 'https://mindspark.example.com/#view=gABC' }, /snapshot link/);
  await refused('something else', 'open_map', { link: 'my launch map' }, /not a MindSpark shared-map link/);
  await refused('a path in place of a map', 'open_map', { link: 'https://mindspark.example.com/#shared=..%2F..%2Fapi%2Fsession' }, /not a MindSpark shared-map link/);
  await refused('a map that is not there', 'open_map', { link: 'https://mindspark.example.com/#shared=missing' }, /no map at this link/);
  await refused('an empty outline', 'create_map', { outline: '' }, /outline/);
  await refused('an outline past the size limit', 'create_map', { outline: '# Big\n' + '- x\n'.repeat(20000) }, /outline/);
  await refused('too many topics', 'create_map', { outline: '# Big\n' + '- x\n'.repeat(2500) }, /2000 topics/);
  await refused('a colour that is not a hex code', 'create_map', { outline: '# A', color: 'javascript:alert(1)' }, /color/);
  app.rooms.set('theirs', { token: 'k', map: structuredClone(app.rooms.get(made.map.id).map) });
  await refused('deleting a map that was shared from the app', 'delete_map', { edit_link: 'https://mindspark.example.com/#shared=theirs:k' }, /not made with create_map/);
  app.rooms.get('theirs').locked = true;
  await refused('a map its owner has limited to signed-in people', 'open_map', { link: 'https://mindspark.example.com/#shared=theirs:k' }, /Manage access/);
  app.fetch.down = true;
  await refused('MindSpark being unreachable', 'update_map', { edit_link: editUrl, title: 'x' }, /could not be reached/);
  app.fetch.down = false;
  check('none of these changed the map', JSON.stringify(app.rooms.get(made.map.id).map) === before);
}

console.log('\n=== Rate limit ===');
{
  await call('open_map', { link: made.map.viewUrl }, { 'openai/subject': 'anon-7' });
  check('the limit is asked about ChatGPT\'s anonymous id', subjects.at(-1) === 'anon-7', subjects.at(-1));
  allowed = false; app.log.length = 0;
  const r = await call('create_map', { outline: '# A' });
  check('past the limit the call is refused before anything is stored', r.isError && /Too many requests/.test(r.text) && !app.log.length, r.text);
  allowed = true;
}

console.log('\n=== delete_map ===');
{
  const r = await call('delete_map', { edit_link: made.map.editUrl });
  const left = app.rooms.get(made.map.id).map;
  check('the contents are gone from the room', !r.isError && Object.keys(left.nodes).length === 1 && !JSON.stringify(left).includes('Landing'), left);
  const o = await call('open_map', { link: made.map.viewUrl });
  check('its links say it was deleted', o.isError && /was deleted/.test(o.text), o.text);
  check('and nothing about it is kept', env.KEEPER.all.get(made.map.id).data.size === 0 && env.KEEPER.all.get(made.map.id).alarm === null);
}

await client.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
