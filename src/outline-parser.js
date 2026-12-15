// Converts a Markdown outline into a MindSpark node tree. Supports the two outline
// styles MindSpark itself recognizes: '#'/'##'/'###' headings, and '-'/'*' bullets
// nested by 2-space indentation. Both styles can be mixed (a heading followed by
// bulleted children), matching what the app's own Markdown mode round-trips.
//
// Every line with text becomes a topic. Numbered lines and plain sentences used to
// be skipped without a word, so pasted notes like "Budget is 40k" or "1. Book
// flights" never reached the map; they now nest exactly like a bullet with the
// same indentation.

// Starts with a letter: an all-digit id is an integer-like object key, which
// JavaScript moves ahead of every other key, and key order is sibling order.
const uid = () => 'n' + Math.random().toString(36).slice(2, 9);

const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Minimal, deliberately non-exhaustive inline-markdown -> HTML conversion, covering
// the formatting Claude naturally reaches for in an outline. Order matters: bold
// before italic, so **x** isn't first partially consumed by the italic pattern.
export function inlineMdToHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<i>$1</i>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

const TASK_MARKS = { ' ': 'todo', '': 'todo', x: 'done', X: 'done', '/': 'doing', '-': 'doing' };

// One outline line -> { kind, depth, text, task } relative to the heading it sits
// under, or null for a line that carries no text of its own.
function readLine(line, headingDepth) {
  const h = /^(#{1,6})\s+(.*)$/.exec(line);
  if (h) return withTask({ kind: 'heading', depth: h[1].length, text: h[2].trim() });
  const t = line.trim();
  // Horizontal rules, code fences and a table's |---| row are markup, not content.
  if (/^([-*_])(\s*\1){2,}$/.test(t) || /^(```|~~~)/.test(t) || (/^[\s:|-]+$/.test(t) && /-/.test(t) && /\|/.test(t))) return null;
  const m = /^(\s*)(?:[-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line) || /^(\s*)(?:>\s*)?(.*)$/.exec(line);
  const indent = m[1].replace(/\t/g, '  ').length;
  return withTask({ kind: 'line', depth: headingDepth + 1 + Math.floor(indent / 2), text: m[2].trim() });
}
function withTask(item) {
  const m = /^\[([ xX/-]?)\]\s+(.*)$/.exec(item.text);
  return m ? { ...item, text: m[2].trim(), task: TASK_MARKS[m[1]] } : item;
}

const splitLines = outline => String(outline).split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim() !== '');

// Adds each line to `nodes`, nested under `topId` (depth 0).
function addLines(lines, nodes, topId, headingDepth) {
  const stack = [{ depth: 0, id: topId }];
  for (const raw of lines) {
    const item = readLine(raw, headingDepth);
    if (!item || !item.text) continue;
    if (item.kind === 'heading') headingDepth = item.depth;
    while (stack.length > 1 && stack[stack.length - 1].depth >= item.depth) stack.pop();
    let id = uid();
    while (nodes[id]) id = uid();
    nodes[id] = { id, text: inlineMdToHtml(item.text), parent: stack[stack.length - 1].id };
    if (item.task) nodes[id].task = item.task;
    stack.push({ depth: item.depth, id });
  }
}

/**
 * @param {string} outline - Markdown outline text.
 * @param {string} [title] - Map title; defaults to the first heading or first line.
 * @returns {{id:string, title:string, rootId:string, nodes:object}} a ready-to-save map
 */
export function outlineToMap(outline, title) {
  const lines = splitLines(outline);
  if (lines.length === 0) throw new Error('Outline is empty');

  const rootId = uid();
  // The outline's first line supplies the map title (its own heading level, if any,
  // becomes the baseline everything else nests under) — and is then excluded from
  // the tree-building loop below, so it doesn't ALSO show up as a duplicate child.
  const first = readLine(lines[0], 0);
  const rootTitle = title || first?.text || 'Untitled map';
  const nodes = { [rootId]: { id: rootId, text: inlineMdToHtml(rootTitle), parent: null, x: 0, y: 0, side: 'root', color: '#fff' } };
  addLines(lines.slice(1), nodes, rootId, first?.kind === 'heading' ? first.depth : 0);
  return { id: uid(), title: rootTitle, rootId, nodes };
}

/**
 * Adds an outline's topics to an existing node tree, under `parentId`. Unlike
 * outlineToMap, the first line is a topic like any other.
 * @returns {string[]} the new node ids, in outline order
 */
export function addOutlineTo(nodes, parentId, outline) {
  const before = new Set(Object.keys(nodes));
  addLines(splitLines(outline), nodes, parentId, 0);
  return Object.keys(nodes).filter(id => !before.has(id));
}
