<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-dark.svg">
    <img width="100%" src="docs/images/cover-light.svg" alt="ThinkShaper">
  </picture>
</p>

<h3 align="center">一张你和 Codex 都能编辑的本地画布。</h3>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml"><img alt="构建与测试" src="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="INSTALL.md"><img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-38755B?logo=nodedotjs&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-72599b.svg"></a>
</p>

<p align="center">
  <a href="#用-codex-安装"><img height="36" alt="用 Codex 安装" src="docs/images/install-zh.svg"></a>&nbsp;
  <a href="#本地试用"><img height="36" alt="本地试用" src="docs/images/demo-zh.svg"></a>
</p>

<p align="center">
  <sub><a href="README.md" lang="en">English</a> &nbsp; · &nbsp; <a href="#orca-和命令行">Orca 和命令行</a> &nbsp; · &nbsp; <a href="docs/architecture.md">项目架构</a></sub>
</p>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/raw/refs/heads/main/docs/media/alpine.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/alpine-still.webp">
      <img width="100%" src="docs/media/alpine.webp" alt="在导图上选中白天和夜晚，生成一张山间壁纸。双击画布里的 HTML，在日照和月光之间切换。">
    </picture>
  </a>
</p>

<p align="center">
  <sub><a href="https://github.com/zhangjunmengyang/ThinkShaper/raw/refs/heads/main/docs/media/alpine.mp4">下载英文短片（14 秒，MP4）</a> · <a href="docs/demo/alpine">示例文件</a></sub>
</p>

点击「白天」，按住 <kbd>Shift</kbd> 再点「夜晚」，对 Codex 说「把这两个做成能切换昼夜的壁纸」。它能读到你选了哪两条分支，把做好的 HTML 放回设计稿旁边。双击就能试。

画布保存在项目里的 `project.thinkshaper` 文件中。下次换个对话打开它，笔记、连线和你排好的位置都还在。

## 用 Codex 安装

在 Codex 里打开自己的项目，把下面这段话发给它。需要 **Node.js 22 或更高版本**，仓库里已经有编译好的 Skill。

```text
按 https://github.com/zhangjunmengyang/ThinkShaper 的 INSTALL.md 安装 ThinkShaper。
在右侧打开当前项目的画布，引用 README，保留原文件位置。
确认能读取我的选区，并告诉我画布和生成的文件放在哪里。
```

打开 README，选中一段功能说明，点击「引用选中文字」。接着问 **「这段功能是在哪儿实现的？把相关代码文件放到 README 旁边。」**

[安装详情](INSTALL.md) · [Skill 使用指南](plugins/thinkshaper/skills/thinkshaper/SKILL.md)

## 本地试用

用 Git 和 Node.js 22 或更高版本就能在浏览器中打开短片的中文版示例。无需账号、模型密钥或安装项目依赖。

```sh
git clone --depth 1 https://github.com/zhangjunmengyang/ThinkShaper.git
cd ThinkShaper
npm run project -- open --file docs/demo/alpine/alpine.zh-CN.thinkshaper
```

打开命令返回的本机链接。链接含访问凭据，请勿分享。画布可以离线使用。如果想让对话读到你的选区，请在当前对话里让 Skill 打开同一份示例。

- **试试壁纸。** 双击「山间壁纸」，点月亮切到夜景，按 <kbd>Esc</kbd> 回到画布。
- **接着画。** 点「夜晚」，按 <kbd>Tab</kbd> 添加子节点。选中分支后按 <kbd>Enter</kbd> 添加同级节点。
- **改原文。** 双击「设计说明」，直接在排好版的正文上修改。点导图图标，还能把小标题当作分支来编辑。

> [!NOTE]
> 编辑引用的 Markdown 文档或它的导图，都会写回原文件。在这个示例里，改的是 [brief.zh-CN.md](docs/demo/alpine/brief.zh-CN.md)。内嵌笔记则保存在画布里。

<details>
<summary>关闭示例，或换一个项目试试</summary>

```sh
npm run project -- stop --file docs/demo/alpine/alpine.zh-CN.thinkshaper
npm run project -- open --file docs/demo/orbit.zh-CN.thinkshaper
```

在 [Orbit 示例](docs/images/orbit-zh.png) 里点击「逐篇扫描」，按住 <kbd>Shift</kbd> 再点「建立索引」。比较两种离线搜索方案，打开「耗时模拟器」看看从第几次搜索开始值得建索引。关闭时把上面 `stop` 命令里的文件名换成 Orbit 的路径。

</details>

## 画布能放什么

| 内容 | 用法 |
| --- | --- |
| Markdown 和思维导图 | 在正文和导图之间切换，编辑同一份内容。 |
| HTML、图片、PDF、音视频 | 把预览放在笔记旁边，放大后浏览网页、查看图片或阅读 PDF。 |
| Xmind、FreeMind、OPML、MindManager | 先看层级和转换提示，再生成可编辑副本。原件保留在原处。 |
| JSON Canvas | 导入或导出单层画布。子画布和可编辑导图保留在原生文件中。 |

面板连接后，可以选中一条分支、几张卡片、一条连线、一段原文或 PDF 中的一页。提问时，Skill 会读取当前选区。

## Orca 和命令行

在仓库根目录把 `/path/to/project` 换成你的项目目录。下面的命令在同一个终端会话里运行。

```sh
npm run project -- open --project "/path/to/project"
npm run project -- context --project "/path/to/project"
npm run project -- stop --project "/path/to/project"
```

使用 **Orca** 时，在 `open` 后加 `--host orca` 请求右侧分屏。实时传递选区、读写项目文件时用这个本地面板。Orca 原生编辑器使用独立的文档缓冲区。

<details>
<summary>文件位置、选区和分享</summary>

`open` 会复用已有画布，没有时才新建。用 `--file` 指定某一张。打开面板、选中卡片后，运行 `context`，即可在 `panelConnected` 和 `selected` 里核对连接状态和选区。

| 位置 | 内容 |
| --- | --- |
| `project.thinkshaper` | JSON 索引，保存内嵌笔记、导图、位置、连线和相对路径 |
| 原文件路径 | 引用的文档和媒体文件 |
| `thinkshaper/assets/` | 通过 `artifact` 创建的新文件，例如 [alpine.html](docs/demo/alpine/thinkshaper/assets/alpine.html) |
| `thinkshaper/exports/` | 建议的导出目录 |

运行 `paths` 查看实际位置。分享前，先用 `bundle` 核对文件清单，再把返回的标识填入 `bundle --tag STAMP --output new.zip`，打包索引和它直接引用的文件。

[CLI 说明](plugins/thinkshaper/skills/thinkshaper/README.md) · [文件格式](plugins/thinkshaper/skills/thinkshaper/schema.json)

</details>

## 参与开发

开发环境使用 **Node.js 24**。开发演示操作的是 `.cache/demo/` 下的副本。

```sh
npm ci --ignore-scripts
npm run dev
npm run demo:stop
```

**性能实测。** 在 [10,000 张卡片的画布](docs/benchmarks/0.2.0.json)上，平移和缩放的第 95 百分位帧间隔分别为 17.5 毫秒和 17.2 毫秒。测试环境为 Apple M5 Pro、Chrome 156 和 1440 × 900 视口。运行 `npm run bench` 可在自己的设备上[复测](tests/performance/bench.mjs)。

[接入新文件格式或宿主](docs/architecture.md) · [贡献指南](CONTRIBUTING.md) · [编程助手指南](AGENTS.md) · [安全反馈](SECURITY.md)

## 许可

[MIT 许可证](LICENSE) © 2026 Lovecast Inc. · [第三方许可声明](plugins/thinkshaper/skills/thinkshaper/web/THIRD-PARTY-LICENSES.md)
