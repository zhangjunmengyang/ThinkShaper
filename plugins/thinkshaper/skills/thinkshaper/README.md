# ThinkShaper project canvas

A local canvas for Markdown, mind maps, project files and self-contained HTML. A project uses one `project.thinkshaper` JSON index. Open it in a browser, beside a coding agent, or through the macOS file opener. The current interface is in Chinese.

## Install with a coding agent

Ask Codex to follow [INSTALL.md](INSTALL.md) for the current project. It can install the Skill, open the right panel and verify the connection in one conversation. The installer is `scripts/install.mjs`.

## Quick start

Use Node.js 22 or later. From a project folder run the CLI included in this directory. No npm dependencies, model credentials or build step are needed.

```sh
node /path/to/thinkshaper/scripts/thinkshaper.mjs open
```

Open the private loopback URL from the output. Keep the full URL private. The command creates a new index if the project has none. Specify `--file path/to/name.thinkshaper` to pick a file. Run `stop` to close the local service or `--help` to see available commands.

To install a local npm archive use `npm install -g ./thinkshaper-canvas-0.2.0.tgz`, then run `thinkshaper open`. To use the Skill, copy this directory into the host's skills directory. See [SKILL.md](SKILL.md) for the selection protocol and examples.

## First session

1. Double-click the background to write Markdown. Shift+Enter inserts a new line. Name a new map right on the canvas and press Tab to type its first branch. Enter or a click outside saves an entry. Escape discards it. Click the paperclip on the right to pick a project file by name. Drag a tool onto the canvas to place text, a map, a file or a link at a specific point.
   Drag from the dot on one card to another card to connect them. Double-click the line to name it. Select the line and press Delete to disconnect it. Hold Alt or Option to move freely past snap guides. Select multiple cards to align them or distribute three or more evenly.
2. Click a card title to rename it. Press Enter to confirm or Escape to cancel. File names stay unchanged.
   Pinch or double-click the body to zoom in. Click anywhere in the formatted Markdown to write. Use the arrow keys to move between paragraphs. Drag or hold Shift with the arrow keys to select across paragraphs, then delete or replace the selection. Command or Ctrl with A selects the whole body. Use Command or Ctrl with B for bold, I for italics and Z to undo. To edit the source instead, right-click the card and choose 编辑 Markdown 源码. Changes save automatically when you pause or leave. Edits to linked Markdown write back to the project file. HTML cards are previews. Double-click the page itself to scroll or use controls. Escape returns to the canvas. Choose a mind-map branch and press Tab for a child, Enter for a sibling. The question mark key shows shortcuts.
3. Use Ctrl or Command + F to find a passage, highlight it and ask about it in chat. The active local session can read the selection through `context` while the document stays open.
4. Use JSON Canvas interchange for a flat board. For a complete project, inspect `bundle` and then write a ZIP with `bundle --output NEW.zip`. Only directly referenced files and the index travel with it.

## File ownership

Embedded notes and native trees live in the index. Editing a linked Markdown tree changes its original file. Changes are checked against the prior file version. Third-party map conversion creates a separate editable copy. Review unknown indexes and HTML before opening. Keep source files under version control. Session selections, version backups and service details stay in the local state directory.

The CLI is MIT licensed. [Third-party notices](web/THIRD-PARTY-LICENSES.md) cover bundled browser code and converters.
