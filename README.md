# ThinkShaper

**一项目，一张本地画布。** 把项目里的 Markdown、导图、PDF 和 HTML 摆在一起。选中两张卡片，对 Codex 说「只比较这两个」，下一轮讨论就能沿着同一张图继续。

A local project canvas for people and coding agents. Files stay in your project. The canvas is a readable JSON index. The editor UI is currently in Chinese.

[安装与打开](INSTALL.md) · [CLI and Skill](plugins/thinkshaper/skills/thinkshaper/README.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md)

## 让 Codex 打开它

在你想整理的项目里直接说

> 按 https://github.com/zhangjunmengyang/ThinkShaper 的 INSTALL.md 安装 ThinkShaper。在右侧打开当前项目的画布，把 README 和主要文档引用进来，检查能否读到我的选区。告诉我画布和新生成的文件放在哪里。

需要 Node.js 22 或更高版本。仓库带有可直接运行的 Skill，无需安装开发依赖或配置模型。

<img src="docs/images/canvas.png" width="660" alt="项目画布上有 Markdown、导图、子画布和关联的 HTML 预览">

## 在终端试用

从仓库根目录运行下面的命令。把最后一个参数换成你的项目目录。

```sh
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs open --project "/path/to/project"
```

打开返回的本机链接。链接内含访问凭据，请勿分享。在 Orca 终端可加 `--host orca` 请求右侧分屏。要关闭服务，把 `open` 换成 `stop`，沿用同一项目和会话。

- **写作**　双击空白处写 Markdown，点标题改名。双击正文推近后直接修改排版好的全文。支持跨段选择、删除和撤销。
- **导图**　点中分支，按 Tab 新建子节点，Enter 新建同级节点。可以切换 Markdown 和导图。Xmind、OPML 等第三方导图会先预览，再转为独立副本。
- **浏览**　双指移过 HTML 缩略卡片继续移动画布。双击进入网页，按 Esc 回到原来的位置。
- **协作**　选中卡片、连线或原文片段，让当前会话读取选区。Orca 原生文件编辑器使用独立缓冲区，需要选区回传或读写项目文件时请用本地面板。

## 文件归谁管

| 位置 | 内容 |
| --- | --- |
| `project.thinkshaper` | 节点、布局、连线、内嵌正文和相对引用。已有唯一索引时会复用 |
| 原文件路径 | 现有资料留在原位。**编辑引用的 Markdown 或其导图会写回原文件** |
| `thinkshaper/assets/` | 通过 `artifact` 创建的新文件 |
| `thinkshaper/exports/` | 推荐的导出位置，按需创建 |

用 `paths` 查看实际路径。只发索引不会带走它引用的文件。要一起交付，先用 `bundle` 检查文件清单，再用 `bundle --output new.zip` 打包。

## Development

Use Node.js 24. The demo copies [examples](examples/) into `.cache/demo/` on first run and preserves your edits.

```sh
npm ci --ignore-scripts
npm run dev
npm run demo:stop
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) for browser tests, performance budgets and packaging. Agents working on the codebase can start with [AGENTS.md](AGENTS.md).

[MIT](LICENSE) · [Third-party notices](plugins/thinkshaper/skills/thinkshaper/web/THIRD-PARTY-LICENSES.md)
