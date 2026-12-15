// Deleting maps that have gone 90 days without a change.
import { MapKeeper, KEEP_DAYS, keeperFromEnv } from '../src/keeper.js';
import { fingerprint, roomsFromEnv } from '../src/rooms.js';
import { buildLiveMap } from '../src/map-builder.js';
import { fakeEnv } from './fake-app.mjs';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail) : ''}`); } }
console.warn = () => {};
const DAY = 86400000, realNow = Date.now;
let now = realNow();
Date.now = () => now;

async function setup() {
  const { env, app } = fakeEnv(MapKeeper), rooms = roomsFromEnv(env), ref = rooms.newRef(), map = buildLiveMap('# Secret plan\n- A');
  await keeperFromEnv(env).track(ref, await fingerprint(map));
  await rooms.create(map, ref);
  const start = now, k = env.KEEPER.all.get(ref.room);
  // Runs each alarm at its time, until `days` have passed or none is set.
  const run = async days => { while (k.alarm !== null && k.alarm <= start + days * DAY) { now = k.alarm; k.alarm = null; await k.object.alarm(); } now = start + days * DAY; };
  return { app, ref, k, run, room: () => app.rooms.get(ref.room), deleted: () => !!app.rooms.get(ref.room).map.deleted };
}

{
  const t = await setup();
  await t.run(KEEP_DAYS - 1);
  check('kept the day before', !t.deleted());
  await t.run(KEEP_DAYS);
  check(`deleted after ${KEEP_DAYS} days without a change`, t.deleted() && !JSON.stringify(t.room().map).includes('Secret plan'), t.room().map);
  check('its record, with the edit key, is deleted too', t.k.data.size === 0 && t.k.alarm === null);
}
{
  const t = await setup();
  await t.run(80);
  t.room().map.nodes.x = { id: 'x', text: 'edited in MindSpark', parent: null };
  await t.run(KEEP_DAYS + 40);
  check('an edit made in MindSpark keeps it', !t.deleted());
  await t.run(80 + 15 + KEEP_DAYS);
  check('until it too is 90 days old (seen at most 15 days late)', t.deleted());
}
{
  const t = await setup();
  t.room().locked = true;
  await t.run(KEEP_DAYS + 30);
  check('a map its owner signed in and took over is left alone and forgotten', !t.deleted() && t.k.data.size === 0);
}
{
  const t = await setup();
  t.app.fetch.down = true;
  await t.run(KEEP_DAYS + 5);
  check('while MindSpark is unreachable it keeps trying, every day', !t.deleted() && t.k.data.size === 1 && t.k.alarm - now <= DAY);
  t.app.fetch.down = false;
  await t.run(KEEP_DAYS + 7);
  check('and deletes once it can', t.deleted());
}
{
  const { env } = fakeEnv(MapKeeper), keeper = keeperFromEnv(env), ref = { room: 'never-stored', token: 'k' };
  await keeper.track(ref, 'p');
  const k = env.KEEPER.all.get(ref.room); now = k.alarm; await k.object.alarm();
  check('a map that failed to be created is forgotten at the first check', k.data.size === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
