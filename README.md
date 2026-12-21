<p align="center">
  <b>English</b> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-dark.svg">
    <img width="100%" src="docs/images/cover-light.svg" alt="ThinkShaper">
  </picture>
</p>

<h3 align="center">A local canvas for you and your coding agent.</h3>

<p align="center">
  Select two branches. Ask Codex to “compare these two.” Keep the answer next to your files.
</p>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml"><img alt="Build and tests" src="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="package.json"><img alt="Project version" src="https://img.shields.io/github/package-json/v/zhangjunmengyang/ThinkShaper?label=version&amp;color=72599b"></a>
  <a href="INSTALL.md"><img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-38755B?logo=nodedotjs&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-72599b.svg"></a>
</p>

<p align="center">
  <a href="#install-with-codex"><img height="38" alt="Install with Codex" src="docs/images/install.svg"></a>&nbsp;
  <a href="#try-the-demo"><img height="38" alt="Try the demo" src="docs/images/demo.svg"></a>&nbsp;
  <a href="#cli-guide"><img height="38" alt="CLI guide" src="docs/images/guide.svg"></a>
</p>

<p align="center">
  <a href="#try-the-demo">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/orbit-en.png">
      <img width="100%" src="docs/images/orbit-en.webp" alt="Orbit demo. Select Scan and Index on the mind map, open the HTML cost explorer, adjust the number of queries and return to the canvas.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/images/orbit-en.png">Screenshot</a> &nbsp;·&nbsp;
  <a href="docs/demo/orbit.thinkshaper">Canvas</a> &nbsp;·&nbsp;
  <a href="docs/demo/cost.html">HTML</a>
</p>

ThinkShaper keeps a project's notes, mind maps and file references in one readable `.thinkshaper` file. Open it beside a conversation in Codex or Orca, or use the canvas on its own in a browser. Your layout survives the next chat.

## Install with Codex

Paste this into Codex **in the project you want to organize**.

```text
Install ThinkShaper from https://github.com/zhangjunmengyang/ThinkShaper following INSTALL.md.
Open this project's canvas on the right. Link the README and key docs in place.
Check the panel connection and show me where the canvas and generated files live.
```

The prebuilt Skill needs **Node.js 22+**. No npm install, build step or model key is required. [Installation guide](INSTALL.md) · [What the Skill can do](plugins/thinkshaper/skills/thinkshaper/SKILL.md)

## Try the demo

Clone the repository and open the Orbit example shown above. The example uses English content. The editor controls are currently in Chinese.

```sh
git clone --depth 1 https://github.com/zhangjunmengyang/ThinkShaper.git
cd ThinkShaper
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs open --file docs/demo/orbit.thinkshaper
```

Open the local URL in the output. It contains a session token, so keep it private. Edits affect the cloned example.

1. **Compare two ideas.** Click *Scan*, then hold <kbd>Shift</kbd> and click *Index*. In a connected session, ask “Using only these two branches, how many searches justify building the index?”
2. **Check the answer.** Double-click *Cost explorer*. Drag the slider to four queries. In this example, scanning takes 168 ms and indexing takes 144 ms, including startup. Press <kbd>Esc</kbd> to return.
3. **Edit the source.** Double-click *Search brief* and edit across paragraphs. Choose the map icon to work with headings as branches. Add a child with <kbd>Tab</kbd> or a sibling with <kbd>Enter</kbd>.

> [!IMPORTANT]
> Editing a linked Markdown document or its map writes back to the original file. Embedded notes stay in the canvas. Converting a third-party map creates a separate editable copy.

## What goes on a canvas?

| Material | What you can do |
| --- | --- |
| Markdown and mind maps | Switch views, edit formatted text, fold branches and jump back to a passage. |
| HTML, images, audio, video and PDFs | Pan across previews. Double-click to browse an interactive page, inspect an image or read a PDF. |
| Xmind, FreeMind, OPML, MindManager and more | Preview the hierarchy and conversion warnings before importing. [Supported extensions](src/core/outline.mjs) |
| JSON Canvas | Import or export a flat board. Keep the native file for nested boards and editable trees. |
| A chat selection | Refer to selected cards, a specific connection, a quote or a PDF page in the current conversation. |

## CLI guide

From the checkout, replace `/path/to/project` with an existing directory. Use the same terminal session for the following commands.

```sh
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs open --project "/path/to/project"
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs context --project "/path/to/project"
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs stop --project "/path/to/project"
```

`open` reuses an existing index or creates one. Use `--file` to choose a specific canvas. After opening the panel and selecting a card, check `panelConnected` and `selected` in the `context` response.

**Orca** · Add `--host orca` to `open` for a right-hand split. Use this local panel for project file access and live selection. Orca's native editor works in a separate document buffer.

### Where your work lives

| Location | Contents |
| --- | --- |
| `project.thinkshaper` | JSON index with embedded text, trees, positions, connections and relative references |
| Original paths | Linked project documents and media |
| `thinkshaper/assets/` | New files created by the `artifact` command |
| `thinkshaper/exports/` | Suggested destination for exports |

Run `paths` to inspect the actual locations. To share the project, review the file list with `bundle` before running `bundle --output new.zip`. The ZIP includes the index and directly referenced files. [CLI reference](plugins/thinkshaper/skills/thinkshaper/README.md) · [File schema](plugins/thinkshaper/skills/thinkshaper/schema.json)

## Performance

On a **10,000-card** canvas, the 95th percentile frame interval was **17.5 ms** while panning and **17.2 ms** while zooming. This run used an Apple M5 Pro, Chrome 156 and a 1440 × 900 viewport. Results vary by device and workload.

[Raw measurements](docs/benchmarks/0.2.0.json) · [Benchmark code](tests/performance/bench.mjs) · Reproduce with `npm run bench` after setup.

## Contributing

Use **Node.js 24** for development. The development demo works on a copy under `.cache/demo/`.

```sh
npm ci --ignore-scripts
npm run dev
npm run demo:stop
```

Start with the [architecture and extension guide](docs/architecture.md) to add a file renderer or host. See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and packaging, [AGENTS.md](AGENTS.md) for coding agents and [SECURITY.md](SECURITY.md) for private reports.

## License

[MIT](LICENSE) © 2026 Lovecast Inc. · [Third-party notices](plugins/thinkshaper/skills/thinkshaper/web/THIRD-PARTY-LICENSES.md)
