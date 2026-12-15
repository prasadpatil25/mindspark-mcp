import { outlineToMap } from '../../src/outline-parser.js';
import { placeAll } from './placement.js';

const DEFAULT_MAP_COLOR = '#e0613a';   // same default app.js itself uses (PALETTE[0])

/**
 * Builds a new map from a Markdown outline, in the shape the app publishes to a
 * shared room (_shareePayload() in public/app.js).
 *
 * @param {string} outline
 * @param {{title?: string, color?: string}} [opts]
 */
export function buildLiveMap(outline, opts = {}) {
  const { title, rootId, nodes } = outlineToMap(outline, opts.title);
  const map = { v: 1, title, color: opts.color || DEFAULT_MAP_COLOR, layout: 'balanced', rootId, nodes, links: [], vars: {} };
  placeAll(map);
  return map;
}
