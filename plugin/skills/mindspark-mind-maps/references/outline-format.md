# MindSpark outline format

The exact rules `create_map` follows when it turns an outline into a map. They
come from the server's outline parser (`src/outline-parser.js` in
mindspark-mcp).

## Rules

1. **The first line is the root.** Its text becomes the central topic and the
   map's title (unless `title` is passed). It is usually a `# ` heading. If the
   first line is a bullet, its text is used without the bullet marker.
2. **Headings nest by level.** `#` is level 1, `##` level 2, and so on up to
   `######`. A heading goes under the nearest heading above it with a lower
   level. When the root is `# `, `## ` headings are its main branches.
3. **Bullets nest under the heading above them.** A bullet starts with `- `,
   `* ` or `+ `. An unindented bullet is a child of the most recent heading;
   each further two spaces of indentation goes one level deeper. A tab counts as
   two spaces.
4. **Only headings and bullets become topics.** Blank lines and any other line
   (plain sentences, numbered `1.` lines, tables) are skipped, so put every
   topic on a heading or bullet line.
5. **Inline formatting:** `**bold**`, `*italic*` and `` `code` `` are kept.
   Other Markdown (links, images, HTML) is shown as plain text.
6. **Limits:** the outline may be at most 60,000 characters, the title at most
   200, and the colour must be a hex code like `#3a6ea5` or `#38f`.

## Worked example

```markdown
# Renewable energy
## Solar
- Photovoltaic panels
  - Rooftop
  - Utility scale
- Solar thermal
## Wind
- Onshore
- Offshore
## Storage
- **Batteries**
- Pumped hydro
## Challenges
- Intermittency
- Grid upgrades
- Land use
```

This gives a root "Renewable energy" with four branches. "Photovoltaic panels"
has two children, and "Batteries" is shown in bold.

## Mistakes to avoid

- **Prose under a heading.** A paragraph line is skipped. Make it a bullet.
- **Numbered lists.** `1. Step` lines are skipped. Use `- Step 1` instead.
- **Uneven indentation.** Indent by exactly two spaces per level. Odd counts
  round down (three spaces nest the same as two), and four spaces nest two
  levels deep, so a bullet indented four spaces under its parent skips a level.
- **Repeating the root.** Do not repeat the central topic as the first branch.
- **Very large maps.** Past about 150 topics the link gets long enough that
  some browsers will not open it. Split the subject into several maps.
