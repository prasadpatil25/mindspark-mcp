// The ChatGPT plugin bundle in plugin/: what OpenAI's submission checks, checked
// here first so a mistake fails in CI rather than in review.
//
// Sources: developers.openai.com/plugins (build/plugins, build/skills,
// deploy/submission, deploy/app-review) and the published Agent Plugins 1.0.0
// schemas at agent-plugins.org/schemas/1.0.0/. Where the two disagree (the docs
// put `extensions["com.openai"].auth` inside the mcp.json server entry, which
// the schema's additionalProperties:false would reject), this follows the docs,
// because OpenAI runs the review; that one key is the only exception allowed.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../no-login/src/server.js';

let pass = 0, fail = 0;
function check(label, cond, detail) { if (cond) { pass++; console.log(`  OK   ${label}`); } else { fail++; console.log(`  FAIL ${label}  -- ${detail !== undefined ? JSON.stringify(detail).slice(0, 300) : ''}`); } }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(ROOT, 'plugin');
const readJSON = p => JSON.parse(readFileSync(join(PLUGIN, p), 'utf8'));
const plugin = readJSON('plugin.json');
const mcp = readJSON('mcp.json');
const openai = plugin.extensions?.['com.openai'] || {};
const ui = openai.interface || {};
const httpsUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && !x.hash && u.length <= 1024; } catch { return false; } };

// The tools the real server exposes, so test cases and the skill are checked
// against what ChatGPT will actually see, not against a list kept by hand.
const server = createServer({ appUrl: 'https://mindspark.example.com', widgetHTML: '<div></div>', rooms: {}, keeper: {} });
const [st, ct] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: 'plugin-test', version: '1.0.0' });
await Promise.all([server.connect(st), client.connect(ct)]);
const TOOLS = (await client.listTools()).tools.map(t => t.name);
await client.close();

console.log('=== plugin.json: the Agent Plugins manifest ===');
{
  check('$schema names the Agent Plugins 1.0.0 manifest', plugin.$schema === 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  check('name is kebab-case, at most 64 characters', /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plugin.name) && plugin.name.length <= 64, plugin.name);
  const allowed = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  const extra = Object.keys(plugin).filter(k => !allowed.includes(k));
  check('no top-level keys the schema rejects', extra.length === 0, extra);
  check('an explicit semantic version', /^\d+\.\d+\.\d+$/.test(plugin.version), plugin.version);
  check('description present, at most 4000 characters', typeof plugin.description === 'string' && plugin.description.length > 0 && plugin.description.length <= 4000);
  check('author has only name, email and url', plugin.author && Object.keys(plugin.author).every(k => ['name', 'email', 'url'].includes(k)) && plugin.author.name.length <= 120, plugin.author);
  check('at most 25 keywords', Array.isArray(plugin.keywords) && plugin.keywords.length <= 25);
  check('no "apps" entry: a ZIP with apps/.app.json cannot currently be submitted', !('apps' in openai));
  check('no reviewer credentials or instructions in the ZIP (the dashboard takes those)',
    !JSON.stringify(plugin).includes('test_credentials') && !JSON.stringify(plugin).includes('reviewer_instructions'));
}

console.log('\n=== The directory listing ===');
{
  check('displayName at most 30 characters', ui.displayName && ui.displayName.length <= 30, ui.displayName);
  check('shortDescription at most 30 characters', ui.shortDescription && ui.shortDescription.length <= 30, ui.shortDescription);
  check('longDescription at most 4000 characters', ui.longDescription && ui.longDescription.length <= 4000);
  check('developerName at most 80 characters', ui.developerName && ui.developerName.length <= 80);
  // Review rejects a name other than the verified identity (an individual here).
  check('developerName is the verified developer', ui.developerName === 'Prasad Patil');
  check('a category', typeof ui.category === 'string' && ui.category.length > 0);
  for (const k of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL'])
    check(`${k}: HTTPS, no credentials or fragment, at most 1024 characters (required for MCP review)`, httpsUrl(ui[k]), ui[k]);
  check('brandColor is #RRGGBB', /^#[0-9a-fA-F]{6}$/.test(ui.brandColor), ui.brandColor);
  for (const k of ['logo', 'composerIcon']) {
    const p = ui[k] && join(PLUGIN, ui[k]);
    check(`${k} is a ./ path to a file in the bundle`, typeof ui[k] === 'string' && ui[k].startsWith('./') && existsSync(p), ui[k]);
    if (p && existsSync(p)) {
      const b = readFileSync(p);
      const isPng = b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const w = isPng ? b.readUInt32BE(16) : 0, h = isPng ? b.readUInt32BE(20) : 0;
      check(`${k}: a square PNG of at least 48x48, under 5 MiB`, isPng && w === h && w >= 48 && statSync(p).size <= 5 * 1024 * 1024, { w, h });
    }
  }
  // The policy and terms the listing links to are the files shipped here, so a
  // rename cannot leave the listing pointing at nothing once merged.
  for (const [k, file] of [['privacyPolicyURL', 'PRIVACY.md'], ['termsOfServiceURL', 'TERMS.md']]) {
    check(`${k} points at plugin/${file} on main, and the file exists`,
      ui[k] === `https://github.com/prasadpatil25/mindspark-mcp/blob/main/plugin/${file}` && existsSync(join(PLUGIN, file)), ui[k]);
  }
}

console.log('\n=== Review test cases ===');
{
  const tc = openai.review?.test_cases || {};
  const pos = tc.positive || [], neg = tc.negative || [];
  check('exactly five positive cases (initial MCP review requires it)', pos.length === 5, pos.length);
  check('exactly three negative cases', neg.length === 3, neg.length);
  for (const [i, c] of pos.entries()) {
    check(`positive ${i + 1} has description, prompt, tools_triggered and expected_behavior`,
      ['description', 'prompt', 'tools_triggered', 'expected_behavior'].every(f => typeof c[f] === 'string' && c[f].trim()), c);
    const named = (c.tools_triggered || '').split(',').map(s => s.trim()).filter(Boolean);
    check(`positive ${i + 1} names only tools the server exposes`, named.length > 0 && named.every(n => TOOLS.includes(n)), { named, TOOLS });
  }
  for (const [i, c] of neg.entries())
    check(`negative ${i + 1} has description and prompt`, ['description', 'prompt'].every(f => typeof c[f] === 'string' && c[f].trim()), c);
  const prompts = [...pos, ...neg].map(c => c.prompt);
  check('no two cases share a prompt', new Set(prompts).size === prompts.length);
}

console.log('\n=== mcp.json: one remote server, no sign-in ===');
{
  check('$schema names the Agent Plugins 1.0.0 MCP configuration', mcp.$schema === 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  check('no top-level keys beyond $schema and mcpServers', Object.keys(mcp).every(k => ['$schema', 'mcpServers'].includes(k)));
  const entries = Object.entries(mcp.mcpServers || {});
  check('exactly one MCP server (one per plugin)', entries.length === 1, entries.map(e => e[0]));
  const [, s] = entries[0] || [, {}];
  check('streamable HTTP', s.type === 'streamable-http');
  check('an absolute HTTPS URL at /mcp, with no credentials or fragment', httpsUrl(s.url) && new URL(s.url).pathname === '/mcp', s.url);
  check('no headers: public submissions refuse fixed tokens and server headers', !('headers' in s));
  check('auth.type is "none": the server needs no sign-in', s.extensions?.['com.openai']?.auth?.type === 'none', s.extensions);
  check('only the documented extensions key beyond the schema', Object.keys(s).every(k => ['type', 'url', 'extensions'].includes(k)), Object.keys(s));
  // The URL is the deployed no-login Worker: its host starts with that Worker's name.
  const workerName = /^name\s*=\s*"([^"]+)"/m.exec(readFileSync(join(ROOT, 'no-login', 'wrangler.toml'), 'utf8'))?.[1];
  check('the URL is the no-login Worker this repo deploys', !!workerName && new URL(s.url).hostname.startsWith(workerName + '.'), { workerName, url: s.url });
}

console.log('\n=== The skill ===');
{
  const dir = join(PLUGIN, 'skills', 'mindspark-mind-maps');
  const md = readFileSync(join(dir, 'SKILL.md'), 'utf8');
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(md.replace(/\r\n/g, '\n'));
  check('SKILL.md starts with frontmatter', !!fm);
  const field = k => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(fm?.[1] || '')?.[1]?.trim();
  check('frontmatter name matches its directory', field('name') === 'mindspark-mind-maps', field('name'));
  check('frontmatter description says when to use it', /^Use when/.test(field('description') || ''), field('description'));
  check('the skill names every tool the server exposes', TOOLS.every(t => md.includes('`' + t + '`')), TOOLS);
  const refs = [...md.matchAll(/`(references\/[^`]+)`/g)].map(m => m[1]);
  check('the skill points at its reference file', refs.length > 0, refs);
  for (const r of refs) check(`${r} exists beside SKILL.md`, existsSync(join(dir, r)), r);
}

// Domain verification (/.well-known/openai-apps-challenge) is tested with the
// Worker itself in no-login/test/index.test.mjs, which builds the widget first.

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
