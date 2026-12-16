# Developer content editor

`bun run editor` builds `dist-editor/index.html` and serves it on http://localhost:5174/. It edits a **draft** of the
`/content` files in your browser:

1. Pick a tab: Items, Equipment, Recipes, Gathering, Monsters, Skills, Skill shops, Buffs, Enhancements, Rules.
2. Edit fields. Validation runs on every change; errors show on the row and in the header. The row's balance preview
   (chops per unit per tool, crafts and XP per hour) updates as you type.
3. Add, duplicate, disable or delete rows. Deleting is refused while anything still uses the row; disabling is the
   safe choice for anything that has shipped (old saves keep the id).
4. The Balance tab shows tool ladders against resources, recipe throughput and estimated 1→99 hours, using the game's
   own formulas on the draft.
5. The draft is saved in the browser as you work and restored next time.
6. Import / export: download the changed files (only while there are no errors), put them in `/content`, run
   `bun run test`, commit and push. A draft bundle (one file, any state) can be downloaded and imported to move
   unfinished work between machines.

## Why export and commit

GitHub Pages is static hosting: a page cannot change the repository's files. The editor therefore holds no
credentials and never writes to GitHub. The game only changes when exported files are committed and the site is
rebuilt, so the editor grants no administrative power to anyone, and it is not published with the game
(`dist-editor/` is not deployed). Editing from a phone, or by several people, with sign-in and direct saving would
need a small authenticated backend; that is a separate future capability, not something client-side hiding can
provide.

## Extending it

Each tab is a `Tab` in `src/editor/fields.ts`: where the rows live, their fields (text, number, true/false, choice,
item, skill, ingredient lists, drop lists, tool stats, modifiers, JSON) and a blank row. A new registry or a new field
is a few lines there; the form, list, references check and export work from the description.
