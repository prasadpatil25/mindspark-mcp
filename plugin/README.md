# MindSpark plugin for ChatGPT

Mind maps that a person, their team and ChatGPT change together. ChatGPT makes a
map from notes or a plan, and later, in any chat, opens it by its link and updates
it. People edit the same map in the MindSpark app. This folder bundles

- a **skill** (`skills/mindspark-mind-maps/`) telling ChatGPT when to make a map,
  how to update one without rebuilding it, and how to write a good outline (the
  rules are in `references/outline-format.md`);
- the **no-login MCP server** in `../no-login/` (`mcp.json`), which stores the
  maps in MindSpark's shared-map rooms and shows them in the chat.

It replaced the MindSpark GPT: ChatGPT retired custom GPTs on 11 December 2026.

**Status:** version 1.0.1 was not approved (guideline 1.1a: a plugin must do
something ChatGPT does not do itself). It only drew a map from an outline, which
ChatGPT's own interactive answers now cover. Version 2.0.0 is the answer to that:
maps are saved, shared, and changed in place. It was deployed on
15 December 2026 and has not been submitted yet.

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

| Tool | What it does | Read-only | Destructive | Open-world |
|---|---|---|---|---|
| `create_map` | Saves a new map and returns its edit and view links | no | no | yes |
| `open_map` | Reads a map as it is now | yes | no | no |
| `update_map` | Adds, rewords and moves topics, sets task states and notes | no | no | yes |
| `remove_topics` | Deletes topics and what is under them | no | yes | yes |
| `delete_map` | Deletes a map made with `create_map` | no | yes | yes |

Reasons for these, for the submission form: the writing tools are open-world
because a map is on the web, where anyone given its link sees the change.
`update_map` is not destructive because it deletes nothing and its reply carries
the previous value of everything it replaces, so any change can be put back.

## Try it in ChatGPT

1. Go to https://chatgpt.com/plugins, choose **+**, then **Add custom MCP
   server**.
2. Enter the URL above (including `/mcp`), choose no authentication, accept
   the notice and choose **Create as a plugin**.
3. In a new chat, mention the plugin with `@` and ask for a map, e.g. "Turn
   these notes into a map we can keep updating: ..."

After a server change, use **Refresh** on the plugin to reload its tools.

For your workspace only (no public review): Plugins, Personal, the three-dot
menu on the plugin, **Publish**, then choose who can use it. This needs a
workspace admin.

## Submit version 2.0.0

Steps 1 to 4 are done for 2.0.0, except trying it on a phone. They are kept for the
next version.

1. **Deploy the MindSpark app and its collaboration Worker** with the two changes
   named under "Before deploying" in [`../no-login/README.md`](../no-login/README.md).
   One of them is needed for safety.
2. **Deploy the server** (`cd no-login && npm run deploy`) and try all five
   positive test cases in ChatGPT, on the web and on a phone.
3. **Record a new demo** of the five cases and replace
   `demo/mindspark-chatgpt-demo.gif`. Hide the sidebar first, and use a map that is
   deleted at the end: the recording shows its edit link.
4. **Merge to `main`**, so that the privacy policy and terms the listing links to
   are the new ones. Read both first: they are your commitments.
5. **Package:** zip the contents of this folder, not the folder itself. In
   PowerShell: `Compress-Archive -Path plugin\* -DestinationPath mindspark-plugin.zip`.
6. **Upload** it to the existing plugin as a new version, run **Scan Tools**, and
   submit with the release notes below. The server's address cannot change between
   versions; it has not.
7. After approval, publish from the portal. Later tool changes are picked up by a
   daily rescan; changes to the listing, the skill or `plugin.json` need a new ZIP
   and review.

Release notes to paste:

> Version 2.0.0 responds to the 1.1a feedback on version 1.0.1, which only drew a
> map in the chat. Maps are now saved, and shared between ChatGPT and other people.
> ChatGPT can open a map by its link in any later chat, see what teammates changed
> in the MindSpark app, and update that same map: add, reword and move topics, mark
> tasks done, remove topics, or delete the map. Built-in visual answers are part of
> one conversation; these maps last across conversations and are edited by several
> people. New tools: open_map, update_map, remove_topics, delete_map. create_map now
> stores the map, so its annotations and the privacy policy have changed.

## Known gaps

- **Category:** "Productivity" is taken from OpenAI's examples; pick the
  closest title from the dashboard's list when you submit.
- **`mcp.json` and the published schema disagree.** OpenAI's docs put
  `extensions["com.openai"].auth` inside the server entry, which the Agent
  Plugins 1.0.0 schema (`additionalProperties: false`) would reject. This
  follows the docs, since OpenAI runs the review; if the portal's validator
  objects, remove `extensions` from `mcp.json`.
- **Writing without a sign-in.** OpenAI's docs say tools that write data should
  authenticate users. Here the edit link is the permission, as with the app's own
  anonymous share links. A reviewer may still ask for a sign-in.
- **No list of maps.** Without accounts there is nothing to list: a lost edit link
  is a lost map.
- **Full screen does not enlarge the map.** It opens, but a small map keeps its size.
- **Not tested on a phone yet.** The five cases, ticking tasks, Refresh and Full screen
  were tried in ChatGPT on the web on 16 December 2026.
