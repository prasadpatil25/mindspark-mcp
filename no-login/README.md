# mindspark-mcp-no-login

Mind maps that ChatGPT and people edit together, with no account: each map is
reached by its link. This is the server behind the
[ChatGPT plugin](../plugin/README.md).

| | Sign-in | Where maps live | Best for |
|---|---|---|---|
| `mindspark-mcp` (the parent folder) | One shared token | One GitHub account, or a self-hosted MindSpark | Personal use |
| `cloudflare-oauth/` | Each person's GitHub | Each person's own repository | Several people, each with their own maps |
| `no-login/` (this one) | None | MindSpark's shared-map rooms | Anyone, and maps worked on together |

## How it works

```
ChatGPT  ->  this Worker  ->  MindSpark's collaboration Worker  <-  the MindSpark app
                                (one room per map)
```

The app already has shared maps: "Copy edit link" puts a map in a room and gives a
link, `#shared=<room>:<key>`. This server creates and changes rooms through that
same API, so a map made in ChatGPT is an ordinary shared map. The app shows
changes made here within 5 to 30 seconds, and `open_map` sees changes made there.

- **Changes are per topic.** `update_map` sends only the topics that differ, as the
  app does, so two people changing different topics do not undo each other. For the
  same topic, the last change wins.
- **Topics have positions.** The app draws a change that arrives while a map is
  open without laying it out again, so this server places every topic with the
  app's own layout rules (`src/placement.js`).
- **All or nothing.** A call with one bad topic id changes nothing.
- **Old maps are deleted.** Each map made here has a `MapKeeper` Durable Object
  (`src/keeper.js`) that deletes it after 90 days without changes, wherever they are
  made. Opening a map does not count as a change.
- **No MCP sessions.** Every request stands alone, because Cloudflare does not send
  two requests to the same isolate.

| File | What is in it |
|---|---|
| `src/server.js` | The five tools and what they say |
| `src/live-map.js` | Reading and changing a map: plain functions, no network |
| `src/placement.js` | Where topics go |
| `src/rooms.js` | Links, and the shared-map API |
| `src/keeper.js` | Deleting maps after 90 days |
| `src/index.js` | HTTP routes, configuration, rate limits |

## Before deploying

Two things about the MindSpark app's repository matter here.

1. **Needed: rooms without a live socket.** A room's live-session WebSocket accepts
   writes from anyone who knows the room's id, and a view link contains it. So,
   today, someone with only a *view* link could overwrite a map, with some
   technical effort. This server asks for rooms without that socket
   (`X-Room-Socket: off`), but the collaboration Worker has to honour it. Until it
   does, `npm run test:live` fails on "someone with only the view link cannot
   overwrite the map". Do not deploy while it fails.
2. **Advised: opening shared links signed out.** The app asks for a sign-in before
   it opens any `#shared=` link, even for a room that does not need one. The plugin
   works without it, but people (and OpenAI's reviewer) who choose "Open in
   MindSpark" meet a sign-in page first. If that changes, update the texts that
   mention it: `create_map` and the edit-link line in `src/server.js`, the listing
   in `plugin.json`, the skill and the privacy policy.

## Setup

`wrangler.toml` holds the configuration:

- `MINDSPARK_APP_URL`: where the app is, for links.
- `MINDSPARK_COLLAB_URL` and the `COLLAB_API` service binding: the collaboration
  Worker that app uses (`worker/` in its repository). The binding is needed when both
  Workers are in one Cloudflare account; remove it otherwise.
- `USER_LIMIT` and `IP_LIMIT`: calls per minute for one ChatGPT user and for one
  network address.

```bash
npm install
npm run deploy
```

## Testing

```bash
npm test           # offline: map changes, the MCP tools, deletion, HTTP routes
npm run test:live  # the same flow against the app's real collaboration Worker,
                   # both run locally; needs the mindspark repository beside this one
```

Neither deploys anything. What they cannot show is ChatGPT itself: which tool it
picks, and how the chat view behaves there. Try the test cases in
`../plugin/plugin.json` after deploying.
