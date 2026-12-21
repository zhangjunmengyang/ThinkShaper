<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <b>简体中文</b>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-dark.svg">
    <img width="100%" src="docs/images/cover-light.svg" alt="ThinkShaper">
  </picture>
</p>

<h3 align="center">你和编程助手共用的一张本地画布。</h3>

<p align="center">
  选中两条分支，对 Codex 说「只比较这两个」。让它把结论放回原文旁边。
</p>

<p align="center">
  <a href="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml"><img alt="构建与测试" src="https://github.com/zhangjunmengyang/ThinkShaper/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="package.json"><img alt="项目版本" src="https://img.shields.io/github/package-json/v/zhangjunmengyang/ThinkShaper?label=version&amp;color=72599b"></a>
  <a href="INSTALL.md"><img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-38755B?logo=nodedotjs&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-72599b.svg"></a>
</p>

<p align="center">
  <a href="#用-codex-安装"><img height="38" alt="用 Codex 安装" src="docs/images/install-zh.svg"></a>&nbsp;
  <a href="#试用示例"><img height="38" alt="试用示例" src="docs/images/demo-zh.svg"></a>&nbsp;
  <a href="#命令行指南"><img height="38" alt="命令行指南" src="docs/images/guide-zh.svg"></a>
</p>

<p align="center">
  <a href="#试用示例">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/orbit-zh.png">
      <img width="100%" src="docs/images/orbit-zh.webp" alt="Orbit 演示。选中逐篇扫描和建立索引两条分支，双击打开 HTML 耗时模拟器，拖动滑块后回到画布。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/images/orbit-zh.png">静态截图</a> &nbsp;·&nbsp;
  <a href="docs/demo/orbit.zh-CN.thinkshaper">画布源文件</a> &nbsp;·&nbsp;
  <a href="docs/demo/cost.html">图表源码</a>
</p>

ThinkShaper 把项目笔记、导图、布局和文件引用存在一份可读的 `.thinkshaper` 文件里。把它放在 Codex 或 Orca 的对话旁边，或者直接用浏览器打开。下次换个会话，接着同一张图往下聊。

## 用 Codex 安装

在**你想整理的项目**里，把这段话发给 Codex。

```text
按 https://github.com/zhangjunmengyang/ThinkShaper 的 INSTALL.md 安装 ThinkShaper。
在右侧打开当前项目的画布，引用 README 和主要文档，保留原文件位置。
请检查面板连接，告诉我画布和新生成的文件放在哪里。
```

仓库已带预构建的 Skill。准备好 **Node.js 22 或更高版本**即可使用，无需安装 npm 依赖、编译或配置模型密钥。[安装说明](INSTALL.md) · [Skill 使用指南](plugins/thinkshaper/skills/thinkshaper/SKILL.md)

## 试用示例

想直接试试上面的画布？克隆仓库，打开 Orbit 中文示例。

```sh
git clone --depth 1 https://github.com/zhangjunmengyang/ThinkShaper.git
cd ThinkShaper
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs open --file docs/demo/orbit.zh-CN.thinkshaper
```

在浏览器打开命令返回的本机链接。链接含访问凭据，请勿分享。修改会保存在克隆下来的示例中。

1. **选中两个方案。** 点击「逐篇扫描」，按住 <kbd>Shift</kbd> 再点「建立索引」。在已连接的会话里问「只看这两条分支，打开笔记本后要搜几次才值得建索引？」
2. **动手验证。** 双击「耗时模拟器」，把滑块拖到 4 次。按这组示例数据，逐篇扫描要 168 毫秒，索引方案算上启动时间只要 144 毫秒。按 <kbd>Esc</kbd> 回到画布。
3. **直接改原文。** 双击「搜索体验设计」，在原排版上跨段选择、修改。点导图图标，把标题展开成分支。按 <kbd>Tab</kbd> 新增子节点，按 <kbd>Enter</kbd> 新增同级节点。

> [!IMPORTANT]
> 编辑引用的 Markdown 或它的导图会写回原文件。内嵌笔记保存在画布里。第三方导图转换后会生成独立的可编辑副本。

## 画布能放什么

| 内容 | 可以怎么用 |
| --- | --- |
| Markdown 与导图 | 在文档和树之间切换，直接修改排版好的正文，折叠分支，跳回原文。 |
| HTML、图片、音视频和 PDF | 双指移过预览时继续平移画布。双击进入网页、放大图片或阅读 PDF。 |
| Xmind、FreeMind、OPML、MindManager 等 | 先预览层级和转换提示，再决定是否导入。[支持的扩展名](src/core/outline.mjs) |
| JSON Canvas | 导入或导出单层画布。子画布、可编辑导图等信息保留在原生文件中。 |
| 对话选区 | 选中几张卡片、一条连线、一段原文或 PDF 中的内容，让当前会话接着处理。 |

## 命令行指南

从仓库根目录执行，把 `/path/to/project` 换成已有的项目目录。下面的命令都在同一个终端会话里运行。

```sh
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs open --project "/path/to/project"
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs context --project "/path/to/project"
node plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs stop --project "/path/to/project"
```

`open` 会复用已有索引，项目里没有画布时才新建。用 `--file` 指定某一张画布。打开面板、选中卡片后，运行 `context`，即可在 `panelConnected` 和 `selected` 里核对连接状态和选区。

**Orca** · 在 `open` 后加 `--host orca` 请求右侧分屏。读写项目文件、实时传回选区时，用这个本地面板。Orca 原生文件编辑器使用独立的文档缓冲区。

### 文件放在哪里

| 位置 | 内容 |
| --- | --- |
| `project.thinkshaper` | JSON 索引，保存内嵌正文、导图、位置、连线和相对引用 |
| 原文件路径 | 已有的项目文档与媒体文件 |
| `thinkshaper/assets/` | 用 `artifact` 命令创建的新文件 |
| `thinkshaper/exports/` | 推荐的导出目录 |

运行 `paths` 查看实际路径。需要分享时，先用 `bundle` 检查清单，再用 `bundle --output new.zip` 把索引和直接引用的文件打包。[CLI 说明](plugins/thinkshaper/skills/thinkshaper/README.md) · [文件格式](plugins/thinkshaper/skills/thinkshaper/schema.json)

## 性能实测

在 **10,000 张卡片**的画布上，平移和缩放的第 95 百分位帧间隔分别为 **17.5 毫秒**和 **17.2 毫秒**。这次测试使用 Apple M5 Pro、Chrome 156 和 1440 × 900 视口。结果会随设备和工作负载变化。

[原始数据](docs/benchmarks/0.2.0.json) · [测试代码](tests/performance/bench.mjs) · 配好开发环境后，运行 `npm run bench` 复测。

## 参与开发

开发环境使用 **Node.js 24**。开发演示操作的是 `.cache/demo/` 下的副本。

```sh
npm ci --ignore-scripts
npm run dev
npm run demo:stop
```

想加一种文件预览，或接入新的宿主，从[架构与扩展指南](docs/architecture.md)开始。测试和打包见[贡献指南](CONTRIBUTING.md)，编程助手从 [AGENTS.md](AGENTS.md) 开始，安全问题请按[安全说明](SECURITY.md)私下反馈。

## 许可

[MIT 许可证](LICENSE) © 2026 Lovecast Inc. · [第三方许可声明](plugins/thinkshaper/skills/thinkshaper/web/THIRD-PARTY-LICENSES.md)
