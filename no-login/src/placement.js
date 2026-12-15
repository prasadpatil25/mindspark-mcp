// Where topics sit on the MindSpark canvas.
//
// The app lays a shared map out when it is opened, but a change that arrives while
// it is open is only drawn, at whatever x/y it carries. A topic without
// coordinates would land on top of its neighbours in a teammate's open tab, so
// every topic this server writes has a position.
//
// The tree layouts below are the app's own layoutTree() (public/app.js), with the
// same default gaps. Sizes measured by the app (n.w / n.h) are used when the map
// has them, so an unchanged part of the map gets the coordinates it already had.
import { decodeEntities } from '../../web/text-layout.mjs';

const TREES = {
  balanced: { axis: 'x', dir: 1, main: 70, cross: 22, split: true },
  right: { axis: 'x', dir: 1, main: 70, cross: 22 },
  left: { axis: 'x', dir: -1, main: 70, cross: 22 },
  down: { axis: 'y', dir: 1, main: 70, cross: 38, centered: true },
  up: { axis: 'y', dir: -1, main: 70, cross: 38, centered: true }
};

export const plainText = html => decodeEntities(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));

// Estimates only: there are no font metrics outside a browser, and the app
// measures the real size as soon as it draws the topic.
function sizeOf(n) {
  if (n.w > 0 && n.h > 0) return { w: n.w, h: n.h };
  const chars = Math.max(1, ...plainText(n.text).split('\n').map(l => l.length));
  const w = n.width || Math.min(260, Math.max(70, chars * 8 + 34 + (n.task ? 24 : 0)));
  return { w, h: n.height || 24 + 20 * Math.max(1, Math.ceil((chars * 8) / Math.max(30, w - 30))) };
}

export function childIndex(nodes) {
  const kids = new Map();
  for (const id in nodes) {
    const p = nodes[id].parent;
    if (p == null) continue;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(id);
  }
  return id => kids.get(id) || [];
}

function gapsFor(map, base) {
  const own = map.layoutConfig && map.layoutConfig[map.layout || 'balanced'];
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const h = num(own && own.hGap), v = num(own && own.vGap);
  return base.axis === 'x' ? { main: h ?? base.main, cross: v ?? base.cross } : { main: v ?? base.main, cross: h ?? base.cross };
}

/** Sets x, y and side on every topic reachable from the root. Mutates `map.nodes`. */
export function placeAll(map) {
  const tree = TREES[map.layout || 'balanced'];
  if (!tree) return false;
  const { nodes, rootId } = map, kidsOf = childIndex(nodes), gap = gapsFor(map, tree);
  const horiz = tree.axis === 'x';
  const sizes = {};
  for (const id in nodes) sizes[id] = sizeOf(nodes[id]);
  const main = id => (horiz ? sizes[id].w : sizes[id].h), cross = id => (horiz ? sizes[id].h : sizes[id].w);
  const set = (n, m, c) => { if (horiz) { n.x = m; n.y = c; } else { n.y = m; n.x = c; } };
  const open = id => (nodes[id].collapsed ? [] : kidsOf(id));

  const extents = {};
  const extent = id => {
    if (extents[id] === undefined) {
      const cs = open(id);
      extents[id] = Math.max(cross(id), cs.reduce((s, c, i) => s + extent(c) + (i ? gap.cross : 0), 0));
    }
    return extents[id];
  };
  const place = (id, m, top, dir) => {
    set(nodes[id], m, top + (extent(id) - cross(id)) / 2);
    let at = top;
    for (const c of open(id)) {
      place(c, dir > 0 ? m + main(id) + gap.main : m - main(c) - gap.main, at, dir);
      at += extent(c) + gap.cross;
    }
  };
  const assign = (id, side) => { nodes[id].side = side; kidsOf(id).forEach(c => assign(c, side)); };

  nodes[rootId].side = 'root';
  const top = kidsOf(rootId);
  if (tree.centered) {
    top.forEach(k => assign(k, map.layout));
    place(rootId, 0, 0, tree.dir);
    return true;
  }
  const back = [], fwd = [];
  if (tree.split) {
    // A new map splits its branches into two halves in order (the app's
    // balanceRootSides); after that, branches stay on the side they are on and
    // only a new one is put on the lighter side.
    const sided = top.filter(k => ['left', 'right'].includes(nodes[k].side));
    if (!sided.length) top.forEach((k, i) => (i < Math.ceil(top.length / 2) ? fwd : back).push(k));
    else {
      sided.forEach(k => (nodes[k].side === 'left' ? back : fwd).push(k));
      top.filter(k => !sided.includes(k)).forEach(k => (fwd.length <= back.length ? fwd : back).push(k));
    }
  } else (tree.dir > 0 ? fwd : back).push(...top);

  nodes[rootId].x = 0; nodes[rootId].y = 0;
  const mid = sizes[rootId].h / 2;
  for (const [set_, dir, side] of [[fwd, 1, 'right'], [back, -1, 'left']]) {
    set_.forEach(k => assign(k, side));
    let at = mid - set_.reduce((s, k, i) => s + extent(k) + (i ? gap.cross : 0), 0) / 2;
    for (const k of set_) {
      place(k, dir > 0 ? sizes[rootId].w + gap.main : -sizes[k].w - gap.main, at, dir);
      at += extent(k) + gap.cross;
    }
  }
  return true;
}

/**
 * Positions after a change. Tree layouts are laid out again in full; for the others
 * (timeline, radial, grid...) the new topics go beside their parent, staggered, and
 * the app tidies them the next time the map is opened or edited.
 */
export function placeChanged(map, ids) {
  if (placeAll(map)) return;
  const kidsOf = childIndex(map.nodes);
  for (const id of ids) {
    const n = map.nodes[id], p = n && map.nodes[n.parent];
    if (!p) continue;
    n.x = (p.x || 0) + (p.side === 'left' ? -1 : 1) * 220;
    n.y = (p.y || 0) + kidsOf(n.parent).indexOf(id) * 56;
  }
}
