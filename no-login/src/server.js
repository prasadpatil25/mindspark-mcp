import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { buildShareableMap } from './map-builder.js';
import { buildShareToken, buildShareUrl } from '../../src/share-link.js';

const WIDGET_URI = 'ui://widget/mindmap.html';

// The longest outline create_map accepts. A map travels inside its link, and
// past roughly this size the link is too long for many browsers to open; it
// also bounds the work one anonymous call can ask of the Worker.
export const MAX_OUTLINE_CHARS = 60000;

export const SERVER_INSTRUCTIONS =
  'MindSpark turns a Markdown outline into a mind map. Call create_map with an outline: ' +
  'one "# " heading for the central topic, "## " headings or top-level "- " bullets for main branches, ' +
  'and bullets indented two spaces per level below them. It shows the map in the chat and returns a ' +
  'read-only MindSpark link. Nothing is stored and no sign-in is needed; to change a map, call ' +
  'create_map again with the revised outline, which makes a new link.';

function text(s) { return { content: [{ type: 'text', text: typeof s === 'string' ? s : JSON.stringify(s, null, 2) }] }; }
function errorResult(e) { return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }; }

/**
 * @param {{appUrl: string, widgetHTML: string}} opts - appUrl is REQUIRED here
 *   (unlike the other two servers, where it only enables an optional "open in
 *   MindSpark" link) — the share link this server produces IS <appUrl>/#view=...,
 *   so there is nothing useful this tool can return without it.
 */
export function createServer(opts) {
  if (!opts || !opts.appUrl) throw new Error('createServer requires opts.appUrl — the share links this server produces are built from it');
  if (!opts.widgetHTML) throw new Error('createServer requires opts.widgetHTML');
  const appUrl = opts.appUrl.replace(/\/+$/, '');

  // Returned at initialize. ChatGPT reads the start of this most closely, so
  // the first 512 characters carry everything a model needs to use the server.
  const server = new McpServer(
    { name: 'mindspark-mcp-no-login', version: '1.1.0' },
    { instructions: SERVER_INSTRUCTIONS }
  );

  // Same CSP shape as the other two servers' widget resource: this widget makes
  // no external network calls at all, except navigating to the MindSpark app
  // itself for the "Open in MindSpark" link, so redirectDomains is scoped to
  // exactly that one origin and nothing else is allowed.
  let redirectOrigin = null;
  try { redirectOrigin = new URL(appUrl).origin; } catch (e) { /* validated non-empty above; a malformed URL just means no redirect allowlist */ }
  const widgetCSP = { connectDomains: [], resourceDomains: [] };
  if (redirectOrigin) widgetCSP.redirectDomains = [redirectOrigin];
  const legacyWidgetCSP = { connect_domains: [], resource_domains: [] };
  if (redirectOrigin) legacyWidgetCSP.redirect_domains = [redirectOrigin];

  server.registerResource(
    'mindmap_widget',
    WIDGET_URI,
    { title: 'Mind map view', description: 'Interactive visual rendering of a MindSpark map', mimeType: 'text/html;profile=mcp-app' },
    async () => ({
      contents: [{
        uri: WIDGET_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: opts.widgetHTML,
        _meta: {
          ui: { csp: widgetCSP },
          'openai/widgetCSP': legacyWidgetCSP,
          'openai/widgetDomain': 'https://chatgpt.com',
          'openai/widgetPrefersBorder': true
        }
      }]
    })
  );

  server.registerTool('create_map', {
    title: 'Create a mind map',
    description:
      'Use this when the user asks to make, draw, visualize or map out a topic, plan, set of notes or ' +
      'outline as a mind map. Creates the map from a Markdown outline (headings and/or nested bullets) ' +
      'and renders it in the chat. Works without any account or sign-in: nothing is stored on any ' +
      'server, the whole map is encoded into a read-only link that anyone can open in MindSpark. ' +
      'There is no id to edit later; to change the map, call this again with an updated outline, ' +
      'which produces a new link.',
    inputSchema: {
      outline: z.string().min(1).max(MAX_OUTLINE_CHARS).describe('Markdown outline: headings (#, ##, ###) and/or nested bullets (-, *), indented 2 spaces per level'),
      title: z.string().max(200).optional().describe('Override the map title (defaults to the outline\'s first line)'),
      color: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional().describe('Hex color for the root/accent, e.g. "#3a6ea5". Defaults to MindSpark\'s own default accent.')
    },
    outputSchema: {
      id: z.string(),
      title: z.string(),
      rootId: z.string(),
      color: z.string().optional(),
      nodes: z.record(z.string(), z.object({
        text: z.string(),
        parent: z.string().nullable().optional(),
        color: z.string().optional()
      })),
      shareUrl: z.string()
    },
    // Read-only: the tool stores nothing and changes nothing anywhere; it only
    // encodes its input into a link. Not open-world: it talks to no external
    // system. OpenAI's review compares these hints with actual behaviour.
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: {
      'openai/outputTemplate': WIDGET_URI,
      'openai/toolInvocation/invoking': 'Building your mind map…',
      'openai/toolInvocation/invoked': 'Map ready',
      'openai/widgetAccessible': true,
      'openai/resultCanProduceWidget': true,
      ui: { resourceUri: WIDGET_URI }
    }
  }, async ({ outline, title, color }) => {
    try {
      const map = buildShareableMap(outline, { title, color });
      const token = await buildShareToken(map);
      const shareUrl = buildShareUrl(appUrl, token);

      const nodes = {};
      for (const id in map.nodes) {
        const n = map.nodes[id];
        nodes[id] = { text: n.text, parent: n.parent, color: n.color };
      }
      const nodeCount = Object.keys(nodes).length;
      const lengthNote = shareUrl.length > 12000
        ? ' (this is a fairly long link — very long share links may not open in every browser/client)'
        : '';

      return {
        content: [{ type: 'text', text: `Created "${map.title}" (${nodeCount} nodes). Read-only link: ${shareUrl}${lengthNote}` }],
        structuredContent: { id: map.id, title: map.title, rootId: map.rootId, color: map.color, nodes, shareUrl },
        _meta: {
          'openai/outputTemplate': WIDGET_URI,
          'openai/widgetAccessible': true,
          'openai/resultCanProduceWidget': true,
          ui: { resourceUri: WIDGET_URI }
        }
      };
    } catch (e) { return errorResult(e); }
  });

  return server;
}
