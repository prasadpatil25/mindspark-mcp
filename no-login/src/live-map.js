// Reading and changing a map, as plain functions over the map object: no network,
// no MCP. Every change is checked in full before anything is applied, so a call
// with one bad id changes nothing rather than half of what was asked.
import { addOutlineTo, inlineMdToHtml } from '../../src/outline-parser.js';
import { childIndex, placeChanged, plainText } from './placement.js';

export const MAX_TOPICS = 2000;

/** An error whose message is meant for the person, not a fault in the server. */
export class MapError extends Error {}

const clone = o => JSON.parse(JSON.stringify(o));
const oneLine = html => plainText(html).replace(/\s+/g, ' ').trim();
const notesHtml = s => inlineMdToHtml(s).replace(/\r?\n/g, '<br>');
const TASK_BOX = { todo: '[ ] ', doing: '[/] ', done: '[x] ' };
const topics = n => `${n} topic${n === 1 ? '' : 's'}`;
const quote = html => { const t = oneLine(html); return `"${t.length > 80 ? t.slice(0, 79) + '…' : t}"`; };

export function assertMap(map) {
  if (!map || typeof map !== 'object' || !map.nodes || typeof map.nodes !== 'object' || !map.nodes[map.rootId])
    throw new MapError('This link opened, but its contents could not be read as a MindSpark map.');
  // A map anyone with the link can write to may be malformed. With a parentless
  // root and real topics only, every walk from the root ends.
  for (const id in map.nodes) if (!map.nodes[id] || typeof map.nodes[id] !== 'object') delete map.nodes[id];
  if (!map.nodes[map.rootId]) throw new MapError('This link opened, but its contents could not be read as a MindSpark map.');
  map.nodes[map.rootId].parent = null;
  return map;
}

/** The map as an indented outline with the id each topic is edited by. */
export function renderOutline(map) {
  const kidsOf = childIndex(map.nodes), seen = new Set(), lines = [];
  const walk = (id, depth) => {
    if (seen.has(id)) return;      // a parent loop in a damaged map
    seen.add(id);
    const n = map.nodes[id], pad = '  '.repeat(depth);
    const image = n.image ? ' (has an image)' : '';
    lines.push(`${pad}- ${TASK_BOX[n.task] || ''}${oneLine(n.text) || '(no text)'}${image}  [id: ${id}]`);
    const notes = oneLine(n.notes);
    if (notes) lines.push(`${pad}  note: ${notes}`);
    kidsOf(id).forEach(c => walk(c, depth + 1));
  };
  walk(map.rootId, 0);
  const loose = Object.keys(map.nodes).filter(id => !seen.has(id));
  if (loose.length) {
    lines.push('Not connected to the main topic:');
    loose.forEach(id => walk(id, 1));
  }
  return lines.join('\n');
}

export function taskCounts(map) {
  const c = { todo: 0, doing: 0, done: 0 };
  for (const id in map.nodes) if (map.nodes[id].task in c) c[map.nodes[id].task]++;
  return c;
}

// own keys only: "constructor" is not a topic
const has = (map, id) => Object.prototype.hasOwnProperty.call(map.nodes, id);
function need(map, id, what) {
  if (!has(map, id)) throw new MapError(`${what}: there is no topic with id "${id}" in this map. Nothing was changed. Call open_map for the current ids.`);
  return map.nodes[id];
}
function isInside(nodes, id, ancestor) {
  const seen = new Set();
  for (let at = id; at != null && nodes[at] && !seen.has(at); at = nodes[at].parent) { if (at === ancestor) return true; seen.add(at); }
  return false;
}

/**
 * @param {object} before
 * @param {{title?: string, add?: {parent_id: string, outline: string}[],
 *   edit?: {id: string, text?: string, task?: string, notes?: string, color?: string}[],
 *   move?: {id: string, parent_id: string}[]}} change
 * @returns {{map: object, did: string[]}} the changed copy, and what changed, with
 *   the previous value of everything replaced so that any of it can be put back
 */
export function applyUpdate(before, { title, add = [], edit = [], move = [] }) {
  const map = clone(before), nodes = map.nodes, did = [], place = new Set();

  if (title !== undefined && title !== map.title) {
    did.push(`Renamed the map from "${map.title}" to "${title}".`);
    if (oneLine(nodes[map.rootId].text) === String(map.title).trim()) setText(nodes[map.rootId], title);
    map.title = title;
  }
  for (const e of edit) {
    const n = need(map, e.id, 'edit'), was = quote(n.text);
    if (e.text !== undefined) {
      if (!e.text.trim()) throw new MapError(`edit: the new text for ${was} is empty. Nothing was changed. Use remove_topics to delete a topic.`);
      const old = oneLine(n.text);
      setText(n, e.text.trim());
      if (e.id === map.rootId && old === String(map.title).trim()) map.title = oneLine(n.text);
      did.push(`Reworded ${was} to ${quote(n.text)}.`);
    }
    if (e.task !== undefined && e.task !== (n.task || 'none')) {
      did.push(`Task state of ${quote(n.text)}: ${n.task || 'none'} to ${e.task}.`);
      if (e.task === 'none') delete n.task; else n.task = e.task;
    }
    if (e.notes !== undefined) {
      const old = oneLine(n.notes);
      did.push(`${e.notes ? 'Set' : 'Cleared'} the note on ${quote(n.text)}${old ? ` (was: "${old}")` : ''}.`);
      if (e.notes) n.notes = notesHtml(e.notes); else delete n.notes;
    }
    if (e.color !== undefined) {
      did.push(`Colour of ${quote(n.text)}: ${n.color || 'default'} to ${e.color}.`);
      n.color = e.color;
    }
  }
  for (const m of move) {
    const n = need(map, m.id, 'move'), to = need(map, m.parent_id, 'move');
    if (m.id === map.rootId) throw new MapError('move: the central topic cannot be moved. Nothing was changed.');
    if (isInside(nodes, m.parent_id, m.id)) throw new MapError(`move: ${quote(n.text)} cannot go under itself or one of its own subtopics. Nothing was changed.`);
    if (n.parent === m.parent_id) continue;
    did.push(`Moved ${quote(n.text)} from under ${nodes[n.parent] ? `${quote(nodes[n.parent].text)} [id: ${n.parent}]` : 'nothing'} to under ${quote(to.text)}.`);
    n.parent = m.parent_id;
    delete n.side;
    place.add(m.id);
  }
  for (const a of add) {
    const parent = need(map, a.parent_id, 'add');
    const ids = addOutlineTo(nodes, a.parent_id, a.outline);
    if (!ids.length) throw new MapError(`add: the outline for ${quote(parent.text)} has no topics in it. Nothing was changed.`);
    ids.forEach(id => place.add(id));
    did.push(`Added ${topics(ids.length)} under ${quote(parent.text)}.`);
  }
  if (Object.keys(nodes).length > MAX_TOPICS) throw new MapError(`That would take the map past ${MAX_TOPICS} topics. Nothing was changed. Start another map for part of it.`);
  if (did.length) placeChanged(map, place);
  return { map, did };
}
function setText(n, text) {
  n.text = inlineMdToHtml(text);
  delete n.w; delete n.h;        // measured for the old text
}

/** Removes topics and everything under them. */
export function applyRemove(before, ids) {
  const map = clone(before), gone = new Set(), did = [];
  for (const id of ids) {
    need(map, id, 'remove');
    if (id === map.rootId) throw new MapError('The central topic cannot be removed. Nothing was changed. To delete the whole map, use delete_map.');
  }
  const kidsOf = childIndex(map.nodes);
  for (const id of ids) {
    if (gone.has(id)) continue;
    const size = gone.size, stack = [id];
    while (stack.length) { const at = stack.pop(); if (!gone.has(at)) { gone.add(at); stack.push(...kidsOf(at)); } }
    const under = gone.size - size - 1;
    did.push(`Removed ${quote(map.nodes[id].text)}${under ? ` and ${topics(under)} under it` : ''}.`);
  }
  gone.forEach(id => delete map.nodes[id]);
  map.links = (map.links || []).filter(l => l && !gone.has(l.from) && !gone.has(l.to));
  placeChanged(map, []);
  return { map, did };
}

/**
 * The room's PATCH operations that turn `before` into `after`: the same per-topic
 * merge the app's own saves use (cloudDiff() in public/app.js), so a teammate's
 * change to another topic at the same moment is kept.
 */
export function diffOps(before, after) {
  const ops = [];
  for (const id in after.nodes) if (JSON.stringify(before.nodes[id]) !== JSON.stringify(after.nodes[id])) ops.push({ t: 'node', id, n: after.nodes[id] });
  for (const id in before.nodes) if (!after.nodes[id]) ops.push({ t: 'del', id });
  if (before.title !== after.title) ops.push({ t: 'meta', k: 'title', v: after.title });
  if (JSON.stringify(before.links || []) !== JSON.stringify(after.links || [])) ops.push({ t: 'meta', k: 'links', v: after.links });
  return ops;
}
