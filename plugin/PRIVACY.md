# MindSpark plugin for ChatGPT: privacy policy

_Last updated: 15 December 2026_

This policy covers the MindSpark plugin for ChatGPT, the server it calls
(`https://mindspark-mcp-no-login.githubpage.workers.dev/mcp`) and the MindSpark
storage that server saves maps in.

## What is received

- **Map content.** When ChatGPT makes or changes a map, it sends the topics,
  notes, task states, title and colours. ChatGPT writes these from your
  conversation, so they can contain anything you asked to be put on the map.
- **The map's link**, when ChatGPT opens or changes a map.
- **An anonymous identifier** that ChatGPT sends with each request so that
  services can limit use, and the network address the request comes from. They
  are used to count requests over one minute, and are not stored with your maps.

The server does not receive your name, email address or conversation history.
The plugin has no sign-in and no cookies.

## What is stored, and for how long

A map you make with the plugin is stored so that it can be opened and changed
later. Along with it are stored its edit key and the date it was last seen to
change. They are used only to store, show, change and delete the map.

- A map is deleted after 90 days without changes. Changes are checked for every
  15 days, so it can take up to 15 days longer.
- You can delete a map at any time: ask ChatGPT to delete it, with its edit link.
- Deleting replaces the map's contents with an empty map at once. The hosting
  provider's recovery copies may hold the old contents for up to 30 days more.
- If someone with the edit link signs in to MindSpark and takes ownership of the
  map there, it becomes theirs and is no longer deleted automatically.

## Who can see a map

- Anyone who has a map's view link or edit link can read it.
- Anyone who has the edit link can also change it or delete it.

The links cannot be guessed, but they are not protected in any other way, so
share them only with people who may see the map. Do not put passwords, health
information, government identifiers or payment details on a map.

When someone opens a link in the MindSpark app, the app asks them to sign in with
a GitHub, GitLab, Gitea or Forgejo account. That sign-in belongs to the app, not
to this plugin.

## Hosting

The server and the storage run on Cloudflare. Cloudflare processes each request
to deliver it and may keep technical request data such as IP addresses under its
own privacy policy: https://www.cloudflare.com/privacypolicy/

Your use of ChatGPT is governed by OpenAI's privacy policy:
https://openai.com/policies/privacy-policy

## No other sharing

We do not sell map content, share it with anyone else, or use it for any other
purpose, including advertising or training models.

## Changes and contact

Changes to this policy are published at this address with a new date. For
questions, open an issue at
https://github.com/prasadpatil25/mindspark-mcp/issues
(issues are public, so do not include a map's link).
