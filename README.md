<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-dark.svg">
    <img width="100%" src="docs/images/cover-light.svg" alt="ThinkShaper">
  </picture>
</p>

<h3 align="center">A local canvas you and Codex can edit together.</h3>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml"><img alt="Build and tests" src="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="INSTALL.md"><img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-38755B?logo=nodedotjs&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-72599b.svg"></a>
</p>

<p align="center">
  <a href="#install-with-codex"><img height="36" alt="Install with Codex" src="docs/images/install.svg"></a>&nbsp;
  <a href="#try-it-locally"><img height="36" alt="Try locally" src="docs/images/demo.svg"></a>
</p>

<p align="center">
  <sub><a href="README.zh-CN.md" lang="zh-CN">简体中文</a> &nbsp; · &nbsp; <a href="#orca-and-the-cli">Orca &amp; CLI</a> &nbsp; · &nbsp; <a href="docs/architecture.md">Architecture</a></sub>
</p>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/raw/refs/heads/main/docs/media/alpine.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/alpine-still.webp">
      <img width="100%" src="docs/media/alpine.webp" alt="Two mind map branches, Day and Night, become an interactive Alpine wallpaper. Open the HTML card and switch from sunlight to moonlight.">
    </picture>
  </a>
</p>

<p align="center">
  <sub><a href="https://github.com/zhangjunmengyang/ThinkShaper/raw/refs/heads/main/docs/media/alpine.mp4">Download video · 14s · MP4</a> · <a href="docs/demo/alpine">Example files</a></sub>
</p>

Select **Day** and **Night** on the map with <kbd>Shift</kbd>-click. Ask Codex to “turn these two into a wallpaper with a day/night switch.” It can read your selection and put a working HTML page beside the brief. Double-click the page to try it.

The canvas lives in your project as a readable `project.thinkshaper` file. Open it in a new conversation and your notes, connections and layout are still there.

## Install with Codex

Open your project in Codex and paste this prompt. You need **Node.js 22+**. The repository ships a prebuilt Skill, so there's nothing to compile.

```text
Install ThinkShaper from https://github.com/zhangjunmengyang/ThinkShaper using INSTALL.md.
Open this project's canvas on the right and link its README in place.
Check that you can read my selection and show me where the files live.
```

Try it on your README. Highlight a feature description, choose **引用选中文字** (quote selection), then ask **“Which files implement this? Put them next to the README.”**

[Installation details](INSTALL.md) · [Skill instructions](plugins/thinkshaper/skills/thinkshaper/SKILL.md)

## Try it locally

Run the finished Alpine example in a browser with Git and Node.js 22+. No account, model key or dependency install is needed. The example content is in English. Editor controls are currently in Chinese.

```sh
git clone --depth 1 https://github.com/zhangjunmengyang/ThinkShaper.git
cd ThinkShaper
npm run project -- open --file docs/demo/alpine/alpine.thinkshaper
```

Open the local URL printed by the command. Keep it private because it includes a session token. You can explore the canvas offline. To chat about a selection, open the same example through the Skill in your conversation.

- **Try the wallpaper.** Double-click *Alpine*, click the moon, then press <kbd>Esc</kbd> to return.
- **Edit the map.** Click *Night* and press <kbd>Tab</kbd> to add a child. Press <kbd>Enter</kbd> on a branch to add a sibling.
- **Edit the brief.** Double-click *Design brief* and type directly in the formatted document. Use the map icon to edit its headings as branches.

> [!NOTE]
> Edits to a linked Markdown file write back to the original, including edits made in map view. In this example, that file is [brief.md](docs/demo/alpine/brief.md). Embedded notes stay inside the canvas.

<details>
<summary>Stop the demo or try a second example</summary>

```sh
npm run project -- stop --file docs/demo/alpine/alpine.thinkshaper
npm run project -- open --file docs/demo/orbit.thinkshaper
```

In the [Orbit example](docs/images/orbit-en.png), select *Scan* and <kbd>Shift</kbd>-click *Index*. Compare the two approaches to offline search, then open *Cost explorer* to see when indexing pays off. Stop it with the same command using the Orbit file.

</details>

## What you can bring to the canvas

| Start with | What you can do |
| --- | --- |
| Markdown and mind maps | Switch between a document and its tree. Edit either view and keep one source. |
| HTML, images, PDFs, audio and video | Arrange previews beside notes. Zoom in to use a page, inspect an image or read a PDF. |
| Xmind, FreeMind, OPML and MindManager | Preview the hierarchy and conversion warnings. Convert to an editable copy and keep the original. |
| JSON Canvas | Import and export flat boards. Keep the native file for nested boards and editable trees. |

In a connected session you can refer to a branch, several cards, a connection, a quoted passage or a PDF page. The Skill reads the current selection when you ask.

## Orca and the CLI

From the checkout, replace `/path/to/project` with your project directory. Run these commands in the same terminal session.

```sh
npm run project -- open --project "/path/to/project"
npm run project -- context --project "/path/to/project"
npm run project -- stop --project "/path/to/project"
```

For **Orca**, add `--host orca` to `open` to request a right-hand split. Use the local panel for live selection and project files. The native Orca editor has its own document buffer.

<details>
<summary>File locations, selection and sharing</summary>

`open` reuses an existing canvas or creates one. Use `--file` for a specific canvas. After opening the panel and selecting a card, check `panelConnected` and `selected` in the `context` response.

| Location | Contents |
| --- | --- |
| `project.thinkshaper` | JSON index with embedded notes, trees, positions, connections and relative file paths |
| Original paths | Linked documents and media |
| `thinkshaper/assets/` | Files created with `artifact`, such as [alpine.html](docs/demo/alpine/thinkshaper/assets/alpine.html) |
| `thinkshaper/exports/` | Suggested destination for exports |

Run `paths` to inspect locations. Before sharing, review the manifest with `bundle`. Use the returned stamp with `bundle --tag STAMP --output new.zip` to include the index and directly referenced files.

[CLI reference](plugins/thinkshaper/skills/thinkshaper/README.md) · [File schema](plugins/thinkshaper/skills/thinkshaper/schema.json)

</details>

## Development

Use **Node.js 24** for development. The development server works on a copy under `.cache/demo/`.

```sh
npm ci --ignore-scripts
npm run dev
npm run demo:stop
```

**Performance.** On a [10,000-card canvas](docs/benchmarks/0.2.0.json), the 95th percentile frame interval was 17.5 ms while panning and 17.2 ms while zooming (Apple M5 Pro, Chrome 156, 1440 × 900). Run `npm run bench` to [repeat the measurement](tests/performance/bench.mjs) on your hardware.

[Add a renderer or host](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Agent guide](AGENTS.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE) © 2026 Lovecast Inc. · [Third-party notices](plugins/thinkshaper/skills/thinkshaper/web/THIRD-PARTY-LICENSES.md)
