---
name: mindspark-mind-maps
description: Use when the user asks to make, draw, visualize, map out or brainstorm something as a mind map, or to turn notes, an outline, a plan, a study topic or a document's structure into a map. Also use when they ask to change a MindSpark map made earlier in this conversation. Do not use for plain questions, prose writing, or opening maps saved in someone's MindSpark account.
---

# Making MindSpark mind maps

MindSpark draws a mind map from a Markdown outline. The `create_map` tool
renders the map in the chat and returns a read-only MindSpark link. Nothing is
stored: the map lives inside its link, and there is no map id to edit later.

## Steps

1. Decide what goes on the map.
   - If the user gave notes, an outline or a document, build the map from that
     material only. Do not add facts, names, dates or numbers that are not in it.
   - If the user gave only a topic, choose the branches yourself and keep them
     accurate and general.
   - If the user named a structure ("one branch per day", "pros and cons"),
     use it.
2. Write the outline (format below), then call `create_map` once with it.
   Pass `title` only if the user named the map; pass `color` only if they asked
   for a colour, as a hex code such as `#3a6ea5`.
3. Reply briefly: what the map covers, then the link from the tool result.
   Say once that the link is read-only and that "Make an editable copy" in
   MindSpark saves it to their own workspace.

## Writing the outline

- First line: `# ` and the central topic. It becomes the root.
- Main branches: `## ` headings, or top-level `- ` bullets. Aim for 3 to 7.
- Details: `- ` bullets under a branch, indented two spaces per level.
  Two or three levels below a branch is usually enough.
- Keep each label short, a few words, like a note rather than a sentence.
- `**bold**`, `*italic*` and `` `code` `` work inside a label. Nothing else
  does: no links, images, tables, numbered lists or checkboxes.
- Keep a map under about 150 topics. Every topic lengthens the link, and very
  long links do not open in every browser. Offer to split a large subject into
  several maps.

See `references/outline-format.md` for the exact rules, a worked example and
the mistakes to avoid. Read it before writing a large or deeply nested map.

## Changing a map

There is no way to edit a map in place. When the user asks for a change, call
`create_map` again with the whole revised outline, not only the new part. Tell
them the new link has the change and the earlier link still shows the earlier
version.

## What this cannot do

- Open, list or edit maps saved in a MindSpark account. If asked, explain that,
  and offer to build a new map if they paste its outline or contents.
- Attach notes, checklists, links or images to a topic. Put a short note in
  the label instead, or mention it in your reply.
