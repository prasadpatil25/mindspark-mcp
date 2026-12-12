# MindSpark plugin for ChatGPT

ChatGPT retired custom GPTs on 11 December 2026, and a GPT's custom Actions did
not carry over, so the MindSpark GPT (which called `POST /api/import`) stopped
working. This folder is its replacement: a ChatGPT plugin that bundles

- a **skill** (`skills/mindspark-mind-maps/`) telling ChatGPT when to make a
  map and how to write a good outline, with the exact outline rules in
  `references/outline-format.md`;
- the **no-login MCP server** in `../no-login/` (`mcp.json`), which turns an
  outline into a map, shows it in the chat and returns a read-only MindSpark
  `#view=` link. No account or sign-in, and nothing stored.

```
plugin/
  plugin.json        manifest, directory listing and review test cases
  mcp.json           the MCP server (streamable HTTP, auth "none")
  skills/mindspark-mind-maps/SKILL.md
  skills/mindspark-mind-maps/references/outline-format.md
  assets/icon.png    512x512, the MindSpark app icon
  PRIVACY.md         linked from the listing
  TERMS.md           linked from the listing
```

`npm test` at the repo root runs `test/plugin.test.mjs`, which checks this
bundle against OpenAI's submission rules: field lengths, HTTPS listing URLs,
the icon, exactly five positive and three negative test cases naming only tools
the server really exposes, one streamable-HTTP server with no headers, and the
skill's frontmatter and reference paths.

## The server

Deployed from `../no-login/` (`npm run deploy`) at

    https://mindspark-mcp-no-login.githubpage.workers.dev/mcp

building links for `https://mindspark.githubpage.workers.dev`. Its one tool,
`create_map`, is annotated read-only, not destructive and not open-world,
which is what it does: it stores nothing and calls nothing.

## Try it in ChatGPT

1. Go to https://chatgpt.com/plugins, choose **+**, then **Add custom MCP
   server**.
2. Enter the URL above (including `/mcp`), choose no authentication, accept
   the notice and choose **Create as a plugin**.
3. In a new chat, mention the plugin with `@` and ask for a map, e.g. "Make a
   mind map of the water cycle."

After a server change, use **Refresh** on the plugin to reload its tools.

For your workspace only (no public review): Plugins, Personal, the three-dot
menu on the plugin, **Publish**, then choose who can use it. This needs a
workspace admin.

## Submit to the Plugin Directory

These steps need your OpenAI account, so they are yours to do.

1. **Verify your organization** in the OpenAI Platform dashboard, under the
   name you will publish as. `developerName` in `plugin.json` is "Prasad Patil",
   the verified individual; review rejects any other name. You need the organization owner
   role, or `api.apps.write`.
2. **Merge this branch** so the privacy policy and terms URLs in
   `plugin.json` (which point at `plugin/PRIVACY.md` and `plugin/TERMS.md` on
   `main`) resolve. Read both first: they describe what the server does, but
   they are your commitments.
3. **Record a demo** of the five positive test cases in ChatGPT and add its
   link as `extensions["com.openai"].review.demo_recording_url` in
   `plugin.json`. It is required for review and must be viewable by
   reviewers.
4. **Package:** zip the contents of this folder (not the folder itself), for
   example `cd plugin && zip -r ../mindspark-plugin.zip .`, or in PowerShell
   `Compress-Archive -Path plugin\* -DestinationPath mindspark-plugin.zip`.
5. **Submit** the ZIP in the plugin submission portal, connect the server URL
   and run **Scan Tools**. The scan imports the tool's name, description,
   schemas and annotations from the live server.
6. **Domain verification:** the portal gives a token to serve at
   `/.well-known/openai-apps-challenge`. Set it on the Worker and it is served
   as plain text:

       cd no-login && npx wrangler secret put OPENAI_APPS_CHALLENGE

7. After approval, publish from the portal. The server is rescanned daily, so
   tool changes go live without a new ZIP; changes to the listing, skill or
   this manifest need a new ZIP and review.

## Known gaps

- **Category:** "Productivity" is taken from OpenAI's examples; pick the
  closest title from the dashboard's list when you submit.
- **`mcp.json` and the published schema disagree.** OpenAI's docs put
  `extensions["com.openai"].auth` inside the server entry, which the Agent
  Plugins 1.0.0 schema (`additionalProperties: false`) would reject. This
  follows the docs, since OpenAI runs the review; if the portal's validator
  objects, remove `extensions` from `mcp.json`.
- **Smaller maps than the GPT.** The old GPT sent a full map spec with notes,
  checklists and citations. `create_map` takes an outline, so maps have topics
  with bold, italic and code, but no notes or checklists yet.
- **No rate limiting.** Anyone with the URL can call `create_map`. Each call
  is cheap and bounded (60,000-character outlines), but add a limit if traffic
  ever needs one.
