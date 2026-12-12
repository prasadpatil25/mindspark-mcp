# MindSpark plugin for ChatGPT: privacy policy

_Last updated: 12 December 2026_

This policy covers the MindSpark plugin for ChatGPT and the server it calls,
`https://mindspark-mcp-no-login.githubpage.workers.dev/mcp` (the "MindSpark
server").

## What the MindSpark server receives

When ChatGPT uses the plugin, it sends the MindSpark server the outline of the
map to draw, and optionally a title and a colour. ChatGPT writes that outline
from your conversation, so it can contain anything you asked to be put on the
map.

The server does not receive your name, email address, ChatGPT account,
conversation history or any identifier for you. There is no sign-in and no
cookie.

## What it does with it

The server turns the outline into a map in memory, encodes the whole map into
a MindSpark link, and sends the map and the link back to ChatGPT. It then
discards them. It has no database or file storage, keeps no copy of your map,
and does not write map content to logs.

## The link

The map's content is inside the link itself, in the part after `#view=`.
Anyone who has the link can open and read the map, so share it only with
people who may see its contents. When the link is opened, MindSpark decodes
the map in the browser; that part of the link is not sent to any server.

If you choose "Make an editable copy" in MindSpark, the map is saved to the
storage you sign in to there (your own GitHub repository, or your own
self-hosted MindSpark server). That is governed by MindSpark and by that
provider, not by this plugin.

## Hosting

The MindSpark server runs on Cloudflare Workers. Cloudflare processes each
request to deliver it and may keep technical request data such as IP addresses
under its own privacy policy: https://www.cloudflare.com/privacypolicy/

Your use of ChatGPT is governed by OpenAI's privacy policy:
https://openai.com/policies/privacy-policy

## No other sharing

We do not sell, share or use map content for any other purpose, including
advertising or training models.

## Changes and contact

Changes to this policy are published at this address with a new date. For
questions, open an issue at
https://github.com/prasadpatil25/mindspark-mcp/issues
