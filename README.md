# ThinkShaper

面向人的自由画布，同时以文件夹的形式供工具和 Agent 按需读取。网页和 Mac 客户端共用 React、TypeScript 和 Excalidraw 编辑器。本机 Node 服务通过 Pi SDK 连接模型网关。项目可独立安装，所有画布模块和构建所需文件都在本仓库。

## 本地运行

需要 Node.js 24 或更高版本。多模态资料处理还需要 Python 3.10+、FFmpeg 和 ffprobe。macOS 原生文字识别需要 Xcode 命令行工具，Linux 使用 Tesseract 及相应语言包。

```sh
npm ci
npm run setup:knowledge
npm run dev -- --port 4776
```

打开 [本地画布](http://127.0.0.1:4776)。首次进入会看到一张可以直接编辑的示例画布。左上角点画布名，可创建空白画布、使用模板、重命名、复制和导入。

```sh
npm run build
npm start
```

`npm start` 在 127.0.0.1:4776 启动正式 Node 服务，提供 `dist/`、Pi 对话、技能和资料处理。可传 `-- --port 端口`。浏览器测试使用生产构建。Mac 安装包内也附有资料处理安装脚本，可用 `bash "/路径/ThinkShaper.app/Contents/Resources/scripts/setup-knowledge.sh"` 初始化。首次测试前运行 `npx playwright install chromium`。也可指定已有的 Google Chrome。

```sh
npm run build
npm test
# 使用本机安装的 Chrome
PLAYWRIGHT_CHANNEL=chrome npm test
```

## 组件和工具

| 类别 | 当前支持 |
| --- | --- |
| 可摆放的画布对象 | 便签、独立文字、思维导图、图片、可原位播放的视频、文档或音频附件、矩形、箭头连线、自由笔迹、区域（框）。多个对象可编组。 |
| 工作区面板 | 我的画布与模板、画布对话、技能库、文件夹（含 Agent 视图与版本历史）、大纲编辑器、资料整理与导图预览。 |
| 创建和绘图 | 便签、导图、图片、视频、添加文件、整理资料；选择与框选、平移、画笔、箭头、矩形、文字、区域、橡皮擦。 |
| 对象编辑 | 拖动、复制、删除、便签换色、编组、图层顺序；导图支持编辑、折叠、展开以及分支吸附、重排和跨图移动。 |
| 画布视图 | 触控板与鼠标手势、缩放、恢复 100%、定位全部对象、沉浸模式。 |

左侧打开画布库、对话、文件夹和技能库。文件夹里可以展开导图大纲。右侧常驻组件和绘图工具，组件可点击或拖到指定位置。底部视图栏管理手势、缩放、定位画布和沉浸模式。触控板模式拖动空白处框选，双指平移。鼠标模式拖动空白处平移，滚轮缩放，按住 Shift 拖动框选。

## 试玩

- **自由画布**支持便签、文字、文件、图片、画笔、连线、区域、拖动、框选、缩放和撤销。单击或按住一个对象时，它会盖到其他对象上方；松手后保留顺序。右键空白、便签、思维导图会出现相应操作。
- **思维导图**支持动画折叠、展开、拖动分支调整位置或父级。选择工具下，从画布或导图的留白处拖出选框，可以批量选中子节点。按 Delete / Backspace 或右键「删除选中分支」可一次删除选中的分支，撤销后恢复。从左侧导航打开大纲，可以直接编辑同一棵树。
- **整理资料**支持粘贴文字、图片、文档和音视频原件。可在浏览器中提取文本型 PDF、DOCX 和 PPTX，导入 Markdown、A2K 网页采集 JSON 和转写文本。预览大纲后生成导图，并可从导图文件返回原始资料。单个原件上限 32 MB。
- **画布文件夹**把便签、导图映射为 Markdown，图片和附件保留原件。右侧「便签」可创建 Markdown 内容，旧版独立创建的 Markdown 卡片打开后会转成便签。选中组件后点上方的放大图标，或双击文件卡、便签和导图主题，即可从原位置放大进入文档；返回时回到相同位置。便签的首行作标题。打开文档，直接点击标题或正文即可编辑 Markdown，停笔后自动保存，返回画布也会保存。图片和视频可以从右侧添加或直接拖入画布，视频支持原位播放，拖动下方文件名可移动卡片。导图主题打开后是这一支的 Markdown 子弹列表。Enter 新建条目，Tab 和 Shift+Tab 调整层级，点击右上角收起图标回到原节点。图片、图形和附件也可以记录 Markdown 正文，附件原件单独保留。可以搜索、预览、改名、移动和下载文件。文件修改自动进入历史，支持单文件恢复。命名快照可以打开为独立画布。
- **画布对话**使用统一输入框，可以直接提问、引用文件、要求记录便签或生成导图。Pi 会按需调用画布工具。会话与画布关联。减号收起面板，从左侧导航重新打开会保留草稿。
- **本地保存**使用 IndexedDB 自动保存画布和版本。打开文件夹可以下载所选文件。

## Agent 文件视图

点左侧导航的文件夹，打开 **Agent 视图**。首屏显示画布名称、用途和一页文件入口。每项都有稳定引用、名称、类型和短描述。新建画布可填用途；留空时随内容生成。便签取文字摘要，导图取一级分支，目录列直属内容，未解析的媒体标明文件格式。文件详情里的铅笔可修改描述；清空后恢复自动生成。点击文件旁的信息按钮可单独查看描述、来源及版本；点文件夹进入下一层，点导图展开直属分支，点文本分段读正文。右侧数字是本次工具返回的紧凑 JSON 实际字节数。每页最多 1,400 个 UTF-8 字节，包括元信息、路径和游标。模型的分词器决定具体 token 数。

浏览器中的七个工具和文件面板操作同一张画布。社区扩展可以在当前页面调用接口。以下示例使用浏览器控制台。

```js
const fs = window.thinkshaper.workspace('社区扩展')
const map = await fs.list()
const page = await fs.list({ kind: 'map' })
const file = page.items[0]
const info = await fs.read({ path: file.ref, scope: 'metadata' })
const branches = await fs.read({ path: file.ref, scope: 'outline' })
const children = await fs.read({ path: file.ref, scope: 'outline', topic: branches.items[0].ref })
```

| 工具 | 用法 |
| --- | --- |
| `list` | 用 `path`、`depth`、`kind`、`match`、`by`、`since` 或 `color` 缩小范围。用相同条件和返回的 `next` 作为 `cursor` 继续。 |
| `read` | 用 `scope: 'metadata'` 单独读取名称、描述、描述来源（自动或自填）、类型、版本及可用的来源和修改记录。画布自身用 `path: '.'`。超长元数据以标有 `encoding: 'json'` 的正文片段返回，按 `nextOffset` 续读。用路径或稳定的 `ref` 读取正文。用 `offset: nextOffset` 和 `expect: etag` 续读。附件默认返回元信息，显式传 `scope: 'source'` 可分段取原件的 data URL。 |
| `create` | 用 `{kind, name, description, content, folder?, source?, sourceExpect?}` 新建便签（`note`）或原生导图（`map`）。来源使用画布内稳定引用或相对路径，保存时记录来源名称、ID 和版本。同名或来源过期会返回错误。 |
| `write` | `{path, content, description?}` 创建或替换文字。`{path, description, expect}` 单独更新描述，也适用于目录和附件。`{path, from: '文件引用@版本号'}` 恢复历史文件。新卡放到空处。 |
| `edit` | `{path, old, new}` 替换唯一匹配的原文。`replaceAll: true` 替换全部匹配。 |
| `move` | `{from, to}` 改名或移入文件夹，引用 ID 和历史随卡保留。 |
| `delete` | `{path}` 删除文件或文件夹。版本历史可以找回之前的文件。 |

从 `read({path, scope:'outline'})` 取得节点引用后，传 `topic` 和 `scope:'metadata'` 可看该节点的标题和摘要。用 `scope:'markdown'` 读这一支，再用 `write({path, topic, format:'markdown', content, expect})` 写回。省略 `topic` 时读写整个对象的文档。

修改已有文件前先用同一客户端读取，也可显式传回读到的 `expect`。版本过期会提示重读。两个窗口各自写成的草稿发生冲突时，可在版本历史里并排选择。采用旧内容会保留其他历史版本。用 `list({path, history:true})` 浏览修改，`read({path, version})` 读取当时的正文。

画布统一分配版本号，每次保存按受影响的文件记录作者、时间和动作。一次操作改动多个文件时共享同一个版本号。人在画布上连续输入会合并保存，浏览、平移和缩放不会产生文件修改记录。用 `write({path, from: ref + '@' + version})` 恢复原文件会追加一条“恢复自 vN”，其他文件继续保留各自的进度。


## Pi SDK 接入

[Pi 适配器](integrations/pi/index.mjs) 使用官方 SDK 的 `createAgentSession` 和 `customTools`。同一会话内提供六个文件工具、canvas_extract，以及 skill_list 和 skill_read。网页通过同源 WebSocket 调用本机服务。服务只返回模型名称和标识，推理凭据保存在本机配置目录。

1. 会话创建时，适配器先调用一次 `list({})`，把第一页目录放进上下文。模型看到嵌套的 Markdown 子弹列表，默认递归列出子目录和文件。传 `depth` 可限制层数，跨目录搜索直接列出画布内的相对路径，结果过长时按游标翻页。
2. 模型调用 `canvas_read({path})` 直接读取正文。默认模式的 `offset` 是从 1 开始的行号，`limit` 是行数。大文件优先在行末分页，超长单行会给出续读列和版本。显式使用 `metadata`、`outline`、`markdown`、`content` 或 `source` 时仍按对应视图返回结构化数据。
3. 模型通过以下六个工具操作画布文件：`canvas_list`、`canvas_read`、`canvas_write`、`canvas_edit`、`canvas_move` 和 `canvas_delete`。写入新路径默认创建 Markdown 便签，`kind: 'map'` 创建导图。覆盖已有文档沿用其类型与版本检查。可在写入时提供 `description`、`source` 和 `sourceExpect`。局部修改用 `edits: [{oldText, newText}]` 一次提交多个不重叠的替换。

以下过程在浏览器工作区即可试用，Pi 工具使用相同的写入逻辑。示例中的文件路径替换为实际资料。

```js
const workspace = window.thinkshaper.workspace('资料整理')
const source = await workspace.read({ path: '访谈原文.md', scope: 'content' })
await workspace.write({
  kind: 'map', path: '访谈整理/上手问题.md',
  description: '归纳首次使用时遇到的问题和对应改进',
  source: source.ref, sourceExpect: source.etag,
  content: '- 组件入口\n  - 从右侧拖入画布',
})
```

画布对话可以选择模型、引用文件、流式显示回复和停止当前任务。每张画布的工具都绑定到自己的编辑器和版本历史。连接中断后，已经写入的卡片保留在画布上。社区宿主可以直接调用 `createCanvasSession(workspace, options)` 取得原生 Pi 会话。

### 模型网关

macOS 使用 `~/Library/Application Support/ThinkShaper/models.json`，其他平台使用 `~/.config/thinkshaper/models.json`，可用 `THINKSHAPER_CONFIG_DIR` 指定配置目录。采用 Pi 的 providers 格式。已有 Rightoo 配置的 Mac 可以一次性导入网关、默认模型和推理档位。此后 ThinkShaper 独立读取自己的配置。

```sh
npm run models:import-rightoo
npm run dev -- --port 4776
```

### Mac 客户端与本机订阅

在 macOS 上构建后，直接打开独立应用。构建需要 Node.js 24+ 和 Xcode 命令行工具。应用内含网页、Node 运行时和后端依赖。画布数据存于 Mac 应用的 WebKit 本地存储，与浏览器之间可以用 `.thinkshaper` 文件交换。

```sh
npm run build:mac
open release/ThinkShaper.app
```

在 Mac 的左上角画布菜单选择「连接外部终端」，选择 Codex 或 Claude Code，然后点击「打开终端」。本机官方 CLI 在自己的登录流程中使用用户的账号，通过 MCP 读取目录、按需展开、创建和编辑卡片。保持画布窗口打开即可继续，断开或切换画布后该次连接失效。网页只显示本机服务已配置的 MaaS 模型。

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:pi
```

## 思维导图快捷键

| 操作                  | 按键               |
| --------------------- | ------------------ |
| 添加子主题 / 同级主题 | Tab / Enter        |
| 插入父主题            | Shift + Tab        |
| 编辑主题              | 空格或 F2          |
| 折叠或展开当前分支    | Option / Alt + .   |
| 移动主题选择          | 方向键             |
| 连续选择              | Shift + ↑ / ↓      |
| 复制分支              | ⌘ / Ctrl + D       |
| 删除选中分支          | Backspace / Delete |

## 实现范围

### 资料处理

右侧「整理资料」中选择图片、音频或视频。原图识别在 Mac 上使用 Vision；语音默认用本地 Whisper tiny。首次运行 `npm run setup:knowledge` 会在 ThinkShaper 配置目录下建立 Python 环境并下载多语言模型。可用 `THINKSHAPER_WHISPER` 指定已安装的 faster-whisper 模型目录。画布中的原件也可以交给同一个 Agent，通过 `canvas_extract` 生成有来源的 Markdown 笔记。原始媒体最大 32 MB。

视频可提取带时码的原话和画面文字，也可以选择「用视觉模型编译视频」。Anything2Knowledge 负责采样、核对证据和生成知识包。视觉编译优先使用已配置的 A2K 服务，否则用 ThinkShaper 模型配置中首个支持图片的模型。视觉服务接收采样画面和同期转写。生成的 ZIP 包在本机配置目录的 `knowledge/`，内含教程、时间线、转写和引用图片。画布原件和会话依然在当前浏览器或客户端的本地存储内。

如有自己的模型服务，在 ThinkShaper 配置目录的 `knowledge.json` 中填写 `A2K_ASR_URL` 和 `A2K_ASR_MODEL`，或 `A2K_VISION_URL` 和 `A2K_VISION_MODEL`（URL 包含 `/v1`）。鉴权分别使用 `A2K_ASR_KEY` 和 `A2K_VISION_KEY`。同名环境变量优先；可用 `npm run setup:knowledge -- --no-model` 跳过本地语音模型下载。运行状态可从同源 `/api/knowledge/status` 查看。

### 画布技能

左侧「技能」可查看说明并在当前对话使用，也可导入单份 SKILL.md 或带 Markdown 参考文件的技能文件夹。每份 SKILL.md 有 YAML 的 `name`、`description` 及正文。专业技能来自 AIOPC-skills 正式导出清单里的 14 项整合包，包含产品策划、市场营销、视觉设计、软件工程、写作编辑、内容运营、图片制作、视频制作、音频制作、销售商务、客户支持、财务经营、管理协作和业务运营。完整包随项目保存在 `vendor/aiopc-skills/packages/`，配套来源记录位于同目录的 `../lineage/`。侧栏可打开原版方法、案例和模板。三项画布技能在 `skills/`，用户导入的技能在 ThinkShaper 配置目录的 `skills/`。Agent 根据名字和描述选择技能，通过 `skill_read` 按需读取正文和参考文档。传 `file: "./"` 或目录能看到包内文件，长文用返回的偏移量续读。专业技能涉及的外部生成、发布等操作仍需相应服务，当前 Agent 可直接完成画布内的文档和导图交付。导入功能支持说明型技能，执行能力由 ThinkShaper 的工具提供。

资料导入兼容 [Anything2Knowledge](https://github.com/zhangjunmengyang/anything2knowledge) 的网页采集格式。文件视图参考 [Flowith 画布文件系统](https://flowith.io/zh/canvas/file-system/)。画布渲染依赖 [Excalidraw](https://github.com/excalidraw/excalidraw)。
