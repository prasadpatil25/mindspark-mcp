// The outline parser shared by all three servers.
import { outlineToMap, addOutlineTo } from '../src/outline-parser.js';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail) : ''}`); } }
// "text" or "text<parent" for every topic but the root
const shape = m => Object.values(m.nodes).filter(n => n.id !== m.rootId).map(n => n.text + (n.parent === m.rootId ? '' : '<' + m.nodes[n.parent].text));
const is = (label, outline, expected) => { const got = shape(outlineToMap(outline)); check(label, JSON.stringify(got) === JSON.stringify(expected), got); };

console.log('=== Every line with text becomes a topic ===');
is('plain sentences and numbered lines are kept', '# Trip\nBudget is 40k\n1. Book flights\n2) Book hotel\n- Pack', ['Budget is 40k', 'Book flights', 'Book hotel', 'Pack']);
is('a sentence under a heading goes under that heading', '# Trip\n## Money\nBudget is 40k', ['Money', 'Budget is 40k<Money']);
is('numbered lines nest by indentation like bullets', '# T\n1. A\n  1. B\n2. C', ['A', 'B<A', 'C']);
is('an indented continuation line goes under its bullet', '# T\n- A\n  more about A', ['A', 'more about A<A']);
is('a year at the start of a line is text, not a list number', '# T\n2026. The plan', ['2026. The plan']);
is('rules, fences and table separators are not topics', '# T\n---\n```\n* * *\n| a | b |\n|---|:-:|\n- A', ['| a | b |', 'A']);
is('headings and bullets nest as before', '# T\n## A\n- a1\n  - a2\n### B\n- b1\n## C', ['A', 'a1<A', 'a2<a1', 'B<A', 'b1<B', 'C']);

console.log('\n=== Tasks ===');
{
  const m = outlineToMap('# T\n- [ ] one\n- [/] two\n- [x] three\n- [-] four\n- [link] five\n## [ ] six');
  const t = Object.fromEntries(Object.values(m.nodes).map(n => [n.text, n.task]));
  check('[ ], [/], [-] and [x] set the task state', t.one === 'todo' && t.two === 'doing' && t.three === 'done' && t.four === 'doing' && t.six === 'todo', t);
  check('other brackets are text', '[link] five' in t && t['[link] five'] === undefined, t);
}

console.log('\n=== Text is stored as HTML, the title as plain text ===');
{
  const m = outlineToMap('# R&D <plan>\n- a < b & **c**');
  check('the title is plain, the central topic escaped', m.title === 'R&D <plan>' && m.nodes[m.rootId].text === 'R&amp;D &lt;plan&gt;', m);
  check('topics are escaped, with formatting kept', shape(m)[0] === 'a &lt; b &amp; <b>c</b>', shape(m));
  check('ids never start with a digit, so topics keep their order', Object.keys(m.nodes).every(id => /^[a-z]/.test(id)));
}

console.log('\n=== addOutlineTo: more topics for an existing map ===');
{
  const m = outlineToMap('# T\n- A');
  const a = Object.values(m.nodes).find(n => n.text === 'A').id;
  const ids = addOutlineTo(m.nodes, a, '## Risks\n- r1\n- r2');
  check('the first line is a topic too, and nesting is kept', JSON.stringify(shape(m)) === JSON.stringify(['A', 'Risks<A', 'r1<Risks', 'r2<Risks']), shape(m));
  check('it returns the new ids', ids.length === 3 && ids.every(id => m.nodes[id]));
}

console.log('\n=== Long hostile lines are handled quickly ===');
{
  const t = Date.now();
  outlineToMap('# T\n' + '-'.repeat(60000) + 'x\n' + '- '.repeat(30000) + 'x\n' + '| -'.repeat(20000) + 'x');
  check('under a second', Date.now() - t < 1000, Date.now() - t);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
