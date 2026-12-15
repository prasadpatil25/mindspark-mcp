import { buildLiveMap } from '../src/map-builder.js';
import { placeAll } from '../src/placement.js';
import { assertMap, applyRemove, applyUpdate, diffOps, renderOutline } from '../src/live-map.js';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail) : ''}`); } }
const idOf = (m, text) => Object.keys(m.nodes).find(id => m.nodes[id].text === text);
const refuses = (label, re, fn) => { let msg = null; try { fn(); } catch (e) { msg = e.message; } check(label, msg !== null && re.test(msg), msg); };

console.log('=== buildLiveMap: the shape the app publishes ===');
{
  const m = buildLiveMap('# Weekend Trip\n## Packing\n- Tent\n- Boots');
  check('title, root, 4 topics, default colour and layout', m.title === 'Weekend Trip' && !!m.nodes[m.rootId] && Object.keys(m.nodes).length === 4 && m.color === '#e0613a' && m.layout === 'balanced', m);
  check('links and vars are present and empty', Array.isArray(m.links) && !m.links.length && !Object.keys(m.vars).length);
  const own = buildLiveMap('# Ignored\n- item', { title: 'Custom', color: '#3a6ea5' });
  check('title and colour overrides', own.title === 'Custom' && own.color === '#3a6ea5');
}

console.log('\n=== Placement: no two topics overlap, in every tree layout ===');
const overlaps = m => {
  const b = Object.values(m.nodes).map(n => ({ t: n.text, x: n.x, y: n.y, w: n.w || 60, h: n.h || 40 }));
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++)
    if (b[i].x < b[j].x + b[j].w && b[j].x < b[i].x + b[i].w && b[i].y < b[j].y + b[j].h && b[j].y < b[i].y + b[i].h) return [b[i], b[j]];
  return null;
};
const big = '# Big Map\n' + [0, 1, 2, 3, 4].map(i => `## Section ${i}\n` + [0, 1, 2, 3].map(j => `- Item ${i}.${j} with a longer label\n  - detail`).join('\n')).join('\n');
for (const layout of ['balanced', 'right', 'left', 'down', 'up']) {
  const m = buildLiveMap(big); m.layout = layout;
  for (const id in m.nodes) delete m.nodes[id].side;
  placeAll(m);
  check(layout, Object.values(m.nodes).every(n => Number.isFinite(n.x) && Number.isFinite(n.y)) && !overlaps(m), overlaps(m));
}
{
  const m = buildLiveMap('# T\n- A\n- B\n- C\n- D');
  check('a new map puts the first half of its branches on the right', ['A', 'B', 'C', 'D'].map(t => m.nodes[idOf(m, t)].side).join() === 'right,right,left,left');
  // Sizes as the app measures them: placing again must not move anything.
  for (const id in m.nodes) { m.nodes[id].w = 123; m.nodes[id].h = 45; }
  placeAll(m); const first = JSON.stringify(m); placeAll(m);
  check('placing twice gives the same positions', JSON.stringify(m) === first);
}

console.log('\n=== applyUpdate ===');
{
  const m = buildLiveMap('# Launch\n## Tasks\n- [ ] Landing page\n- [ ] Demo video\n## Risks\n- Payment approval'), before = JSON.stringify(m);
  const page = idOf(m, 'Landing page'), risks = idOf(m, 'Risks'), tasks = idOf(m, 'Tasks'), video = idOf(m, 'Demo video');
  const { map, did } = applyUpdate(m, {
    add: [{ parent_id: risks, outline: '- App Store review\n  - can take a week' }],
    edit: [{ id: page, task: 'done', notes: 'Live since <Monday>\nsecond line' }, { id: video, text: 'Demo **video** & captions', color: '#ffedc2' }],
    move: [{ id: idOf(m, 'Payment approval'), parent_id: tasks }]
  });
  check('the map passed in is not touched', JSON.stringify(m) === before);
  check('a task is done, with an escaped note', map.nodes[page].task === 'done' && map.nodes[page].notes === 'Live since &lt;Monday&gt;<br>second line', map.nodes[page]);
  check('text and colour changed', map.nodes[video].text === 'Demo <b>video</b> &amp; captions' && map.nodes[video].color === '#ffedc2');
  check('topics were added with their nesting', map.nodes[map.nodes[idOf(map, 'can take a week')].parent].text === 'App Store review');
  check('a topic was moved', map.nodes[idOf(map, 'Payment approval')].parent === tasks);
  check('nothing overlaps afterwards', !overlaps(map), overlaps(map));
  check('the report names each change with its previous value', /todo to done/.test(did.join()) && /Reworded "Demo video" to "Demo video & captions"/.test(did.join()) && new RegExp(`from under "Risks" \\[id: ${risks}\\]`).test(did.join()) && /Added 2 topics under "Risks"/.test(did.join()), did);
  const ops = diffOps(m, map);
  check('the operations rebuild the same map', (() => { const x = JSON.parse(before); for (const o of ops) if (o.t === 'node') x.nodes[o.id] = o.n; else if (o.t === 'del') delete x.nodes[o.id]; else x[o.k] = o.v; return JSON.stringify(x) === JSON.stringify(map); })());
  check('no change means no operations', diffOps(m, applyUpdate(m, { edit: [{ id: page, task: 'todo' }], title: 'Launch' }).map).length === 0);

  const renamed = applyUpdate(m, { title: 'Launch 2' }).map;
  check('renaming the map renames its central topic', renamed.title === 'Launch 2' && renamed.nodes[m.rootId].text === 'Launch 2');
  const reworded = applyUpdate(m, { edit: [{ id: m.rootId, text: 'R&D' }] }).map;
  check('and the other way round', reworded.title === 'R&D' && reworded.nodes[m.rootId].text === 'R&amp;D', reworded.title);

  refuses('an unknown topic id', /no topic with id "nope".*Nothing was changed/, () => applyUpdate(m, { edit: [{ id: page, task: 'done' }, { id: 'nope', text: 'x' }] }));
  refuses('"constructor" is not a topic', /no topic with id/, () => applyUpdate(m, { add: [{ parent_id: 'constructor', outline: '- x' }] }));
  refuses('moving a topic under its own subtopic', /under itself/, () => applyUpdate(m, { move: [{ id: tasks, parent_id: page }] }));
  refuses('moving the central topic', /cannot be moved/, () => applyUpdate(m, { move: [{ id: m.rootId, parent_id: page }] }));
  refuses('emptying a topic', /remove_topics/, () => applyUpdate(m, { edit: [{ id: page, text: '  ' }] }));
  refuses('adding nothing', /no topics/, () => applyUpdate(m, { add: [{ parent_id: page, outline: '---' }] }));
  refuses('growing past the limit', /2000 topics/, () => applyUpdate(m, { add: [{ parent_id: page, outline: '- x\n'.repeat(2000) }] }));

  const other = { ...JSON.parse(before), layout: 'timeline' };
  const t = applyUpdate(other, { add: [{ parent_id: risks, outline: '- one\n- two' }] }).map;
  check('other layouts: new topics get separate places beside their parent', t.nodes[idOf(t, 'one')].y !== t.nodes[idOf(t, 'two')].y && Number.isFinite(t.nodes[idOf(t, 'one')].x));
  check('and nothing else is moved', t.nodes[page].x === other.nodes[page].x);
}

console.log('\n=== applyRemove ===');
{
  const m = buildLiveMap('# T\n- A\n  - A1\n    - A2\n- B');
  const a = idOf(m, 'A'), b = idOf(m, 'B');
  m.links = [{ from: a, to: b }, { from: m.rootId, to: b }];
  const { map, did } = applyRemove(m, [idOf(m, 'A1'), a]);
  check('a branch goes with everything under it', Object.keys(map.nodes).length === 2 && !!map.nodes[b], map.nodes);
  check('so do connections to it, and only those', map.links.length === 1 && map.links[0].to === b);
  check('the report counts what went', did[0] === 'Removed "A1" and 1 topic under it.' && did[1] === 'Removed "A".', did);
  refuses('removing the central topic', /delete_map/, () => applyRemove(m, [m.rootId]));
}

console.log('\n=== Reading a map ===');
{
  const m = buildLiveMap('# T\n- [x] A & B\n  - C');
  m.nodes[idOf(m, 'A &amp; B')].notes = 'first<br>second';
  const out = renderOutline(m);
  check('tasks, notes, plain text and ids are shown', /^- T {2}\[id: \w+\]\n {2}- \[x\] A & B {2}\[id: \w+\]\n {4}note: first second\n {4}- C {2}\[id: \w+\]$/.test(out), out);
  m.nodes.x = { id: 'x', text: 'Loose', parent: 'y' }; m.nodes.y = { id: 'y', text: 'Loop', parent: 'x' }; m.nodes.z = null;
  m.nodes[m.rootId].parent = idOf(m, 'C');
  assertMap(m);
  const damaged = renderOutline(m);
  check('a damaged map (a loop, a null topic, a root with a parent) still reads to the end', /Not connected[\s\S]*Loose/.test(damaged) && !m.nodes.z, damaged);
  check('and can still be changed', applyUpdate(m, { add: [{ parent_id: m.rootId, outline: '- New' }] }).did.length === 1);
  refuses('something that is not a map', /could not be read/, () => assertMap({ __parts: 3 }));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
