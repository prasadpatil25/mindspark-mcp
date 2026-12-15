import { JSDOM } from 'jsdom';
import { assembleWidgetHTML } from '../web/build-widget.mjs';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail) : ''}`); } }

// Load the real assembled widget into a real JSDOM window (so #scroll/#footer/
// #titlebar genuinely exist, matching a real browser), but only eval the
// non-bridge portion of the script — the bridge IIFE talks to window.parent via
// postMessage, which isn't meaningfully testable outside a real host, and isn't
// what this test is checking.
const html = assembleWidgetHTML();
const dom = new JSDOM(html, { runScripts: 'outside-only' });
const scriptText = dom.window.document.querySelector('script').textContent;
const bridgeStart = scriptText.indexOf('(function () {');
const nonBridgeCode = scriptText.slice(0, bridgeStart);
dom.window.eval(nonBridgeCode);

const doc = dom.window.document;
const testMap = {
  id: 'map123',
  title: 'Weekend Plan',
  rootId: 'r',
  nodes: {
    r: { text: 'Root', parent: null },
    a: { text: 'A', parent: 'r', collapsed: false },
    a1: { text: 'A1', parent: 'a' },
    a2: { text: 'A2', parent: 'a' },
    b: { text: 'B', parent: 'r', collapsed: true },
    b1: { text: 'B1', parent: 'b' }
  }
};

console.log('\n=== Initial render: a small map opens whole, apart from the branches it has folded itself ===');
dom.window.renderInto(testMap);
check('a\'s children are visible', !!doc.querySelector('[data-id="a1"]') && !!doc.querySelector('[data-id="a2"]'));
check('b is folded in the map, so its child is hidden', !doc.querySelector('[data-id="b1"]'));
check('b\'s toggle shows a plus, a\'s a minus', doc.querySelector('[data-toggle-id="b"] text').textContent === '+' && doc.querySelector('[data-toggle-id="a"] text').textContent === '\u2212');

console.log('\n=== Clicking a toggle actually expands/collapses (real click, real DOM update) ===');
const click = sel => doc.querySelector(sel).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
{
  click('[data-toggle-id="b"]');
  check('after clicking b\'s toggle, b1 is rendered and the toggle shows a minus', !!doc.querySelector('[data-id="b1"]') && doc.querySelector('[data-toggle-id="b"] text').textContent === '\u2212');
  click('[data-toggle-id="a"]');
  check('after clicking a\'s toggle, a1 and a2 are hidden', !doc.querySelector('[data-id="a1"]') && !doc.querySelector('[data-id="a2"]'));
  check('branch b is unaffected', !!doc.querySelector('[data-id="b1"]'));
  dom.window.renderInto({ ...testMap, title: 'Same map, newer copy' });
  check('a newer copy of the same map keeps the branches as they were left', !doc.querySelector('[data-id="a1"]') && !!doc.querySelector('[data-id="b1"]'));
  doc.querySelector('[data-toggle-id="a"]').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check('Enter on a toggle works like a click', !!doc.querySelector('[data-id="a1"]'));
}

console.log('\n=== Clicking the node body itself (not the toggle) does nothing — read-only view ===');
{
  const rootNode = doc.querySelector('[data-id="r"] rect');
  const beforeHTML = doc.getElementById('scroll').innerHTML;
  rootNode.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  check('clicking a node body does not change the rendered content', doc.getElementById('scroll').innerHTML === beforeHTML);
}

console.log('\n=== Default view: a large map opens as far as fits, level by level ===');
{
  const nodes = { r: { text: 'Root', parent: null } };
  for (let i = 0; i < 6; i++) {
    nodes['m' + i] = { text: 'Main ' + i, parent: 'r' };
    for (let j = 0; j < 4; j++) {
      nodes[`s${i}${j}`] = { text: `Sub ${i}.${j}`, parent: 'm' + i };
      for (let k = 0; k < 3; k++) nodes[`t${i}${j}${k}`] = { text: 'Leaf', parent: `s${i}${j}` };
    }
  }
  dom.window.renderInto({ id: 'large1', title: 'Large', rootId: 'r', nodes });   // 1 + 6 + 24 + 72
  check('main branches and their topics are visible (31 topics)', !!doc.querySelector('[data-id="m5"]') && !!doc.querySelector('[data-id="s53"]'));
  check('the level that would go past 40 is folded', !doc.querySelector('[data-id="t000"]') && doc.querySelector('[data-toggle-id="s00"] text').textContent === '+');
  const wide = { r: { text: 'Root', parent: null } };
  for (let i = 0; i < 60; i++) { wide['w' + i] = { text: 'W', parent: 'r' }; wide['x' + i] = { text: 'X', parent: 'w' + i }; }
  dom.window.renderInto({ id: 'wide1', title: 'Wide', rootId: 'r', nodes: wide });
  check('main branches always show, even when there are more than 40', !!doc.querySelector('[data-id="w59"]') && !doc.querySelector('[data-id="x0"]'));
}

console.log('\n=== Ticking a task: changes the map through the host, and says so when it fails ===');
{
  const settle = () => new Promise(r => setTimeout(r, 5));
  const map = () => ({ id: 'tasks1', title: 'Tasks', rootId: 'r', asOf: Date.now(), viewUrl: 'https://m.example/#shared=r1', editUrl: 'https://m.example/#shared=r1:key',
    nodes: { r: { text: 'Root', parent: null }, a: { text: 'Book venue', parent: 'r', task: 'todo' } } });
  const host = dom.window.eval('__host'), box = () => doc.querySelector('[data-task-id="a"]');
  const calls = []; let answer;
  host.callTool = async (name, args) => { calls.push({ name, args }); return answer(); };

  const view = map(); delete view.editUrl;
  dom.window.renderInto(view);
  check('a map opened from a view link has no task controls', !box());
  dom.window.renderInto(map());
  check('with the edit link the box is a labelled control', box()?.getAttribute('role') === 'checkbox' && box().getAttribute('aria-label') === 'Book venue: to do' && box().getAttribute('aria-checked') === 'false');

  answer = () => { const m = map(); m.nodes.a.task = 'doing'; m.nodes.b = { text: 'Added by a teammate', parent: 'r' }; return { structuredContent: m }; };
  box().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  check('the box changes at once', box().getAttribute('aria-checked') === 'mixed');
  await settle();
  check('it calls update_map with the edit link and only that task', JSON.stringify(calls) === JSON.stringify([{ name: 'update_map', args: { edit_link: 'https://m.example/#shared=r1:key', edit: [{ id: 'a', task: 'doing' }] } }]), calls);
  check('the answer, with a teammate\'s change, is drawn', !!doc.querySelector('[data-id="b"]'));

  answer = () => ({ isError: true, content: [{ type: 'text', text: 'Error: This map was deleted.' }] });
  box().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  await settle();
  check('a refused change is put back', box().getAttribute('aria-checked') === 'mixed');
  check('and the reason is shown', doc.getElementById('status').textContent === 'Not saved. This map was deleted.', doc.getElementById('status').textContent);

  calls.length = 0;
  answer = () => ({ structuredContent: map() });
  dom.window.eval('updateActions()');
  check('the Refresh button shows when the host can call tools', doc.getElementById('refresh').hidden === false);
  doc.getElementById('refresh').click();
  await settle();
  check('Refresh reads the map again and clears the message', calls[0]?.name === 'open_map' && box().getAttribute('aria-checked') === 'false' && doc.getElementById('status').textContent === '', calls);
  calls.length = 0;
  dom.window.renderInto({ ...map(), asOf: Date.now() - 3600000 });
  dom.window.eval('refreshIfOld(); refreshIfOld()');
  await settle();
  check('a map from an old chat is fetched again, once', calls.length === 1 && calls[0].name === 'open_map', calls);
  check('no Full screen button unless the host offers it', doc.getElementById('fullscreen').hidden === true);
  host.callTool = null;
}

console.log('\n=== Default view: a shallow map (nothing beyond depth 1) is not affected ===');
{
  const shallowMap = { id: 'shallow1', title: 'Shallow', rootId: 'r', nodes: { r: { text: 'Root', parent: null }, a: { text: 'A', parent: 'r' }, b: { text: 'B', parent: 'r' } } };
  const dom2 = new JSDOM(html, { runScripts: 'outside-only' });
  dom2.window.eval(nonBridgeCode);
  dom2.window.renderInto(shallowMap);
  check('root and both children all visible (nothing to hide)', !!dom2.window.document.querySelector('[data-id="r"]') && !!dom2.window.document.querySelector('[data-id="a"]') && !!dom2.window.document.querySelector('[data-id="b"]'));
}

console.log('\n=== Default view: the map\'s own explicit collapsed flags still apply (union, not override) ===');
{
  const mapWithExplicitCollapse = {
    id: 'explicit1', title: 'Explicit', rootId: 'r',
    nodes: {
      r: { text: 'Root', parent: null },
      a: { text: 'A', parent: 'r', collapsed: true },   // explicitly collapsed at depth 1 already — redundant with the default, should still work
      a1: { text: 'A1', parent: 'a' }
    }
  };
  const dom3 = new JSDOM(html, { runScripts: 'outside-only' });
  dom3.window.eval(nonBridgeCode);
  dom3.window.renderInto(mapWithExplicitCollapse);
  check('explicitly-collapsed node\'s child stays hidden', !dom3.window.document.querySelector('[data-id="a1"]'));
}
{
  dom.window.renderInto({ ...testMap, appUrl: 'https://myapp.example.com' });
  const footer = doc.getElementById('footer');
  check('footer is shown when a map id is present', footer.className === 'show');
  check('footer shows the open-in-MindSpark link when appUrl is configured', footer.innerHTML.includes('Open in MindSpark'));
  check('link element exists and is clickable', !!doc.getElementById('openInMindSpark'));

  // Regression test for a real bug found in live testing: window.openai.openExternal
  // expects { href }, not { url } — calling it with the wrong key throws "No href
  // provided" inside ChatGPT's own handler. Mock it and click the real link to
  // confirm the exact call shape, not just that the element exists.
  let capturedArgs = null;
  dom.window.openai = { openExternal: (args) => { capturedArgs = args; } };
  doc.getElementById('openInMindSpark').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  check('openExternal was called', !!capturedArgs, capturedArgs);
  check('called with { href: <url> }, not { url: <url> } (the exact bug found live)', capturedArgs && typeof capturedArgs.href === 'string' && capturedArgs.url === undefined, capturedArgs);
  check('href is the correct deep link (?map=<id>)', capturedArgs && capturedArgs.href === 'https://myapp.example.com/?map=map123', capturedArgs && capturedArgs.href);
  delete dom.window.openai;
}
{
  dom.window.renderInto({ ...testMap, appUrl: undefined });
  const footer = doc.getElementById('footer');
  check('footer still shown even without appUrl (always present "at the end", per the request)', footer.className === 'show');
  check('shows a disabled/explanatory message instead of a broken link when appUrl is not configured', footer.innerHTML.includes('MINDSPARK_APP_URL') && !doc.getElementById('openInMindSpark'));
}
{
  // shareUrl (a full, self-contained "#view=" link) takes priority over the
  // id-based ?map= deep link when both are present, and works even without
  // appUrl at all — needed for the no-login server, which has no persisted map
  // to deep-link to by id.
  dom.window.renderInto({ ...testMap, appUrl: 'https://myapp.example.com', shareUrl: 'https://myapp.example.com/#view=gABC123' });
  const footer = doc.getElementById('footer');
  check('footer shown with shareUrl present', footer.className === 'show');
  check('link uses shareUrl, not the ?map=<id> construction, even though appUrl is also set', doc.getElementById('openInMindSpark') && true);
  let capturedArgs = null;
  dom.window.openai = { openExternal: (args) => { capturedArgs = args; } };
  doc.getElementById('openInMindSpark').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  check('href is the exact shareUrl, not a ?map= link', capturedArgs?.href === 'https://myapp.example.com/#view=gABC123', capturedArgs?.href);
  delete dom.window.openai;
}
{
  // shareUrl works even with no appUrl configured at all (the no-login server's
  // actual case — it has no concept of a separately-configured app URL).
  dom.window.renderInto({ ...testMap, appUrl: undefined, shareUrl: 'https://mindspark.example.com/#view=gXYZ789' });
  const footer = doc.getElementById('footer');
  check('shareUrl alone (no appUrl at all) still produces a working link, not the disabled message', !!doc.getElementById('openInMindSpark') && !footer.innerHTML.includes('MINDSPARK_APP_URL'));
}
{
  dom.window.renderInto({ nodes: null, rootId: null });
  const footer = doc.getElementById('footer');
  check('footer hidden when there\'s no real map data at all (nothing to open)', footer.className === '');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
