# ThinkShaper

面向人的自由画布，同时以文件夹的形式供工具和 Agent 按需读取。网页和 Mac 客户端共用 React、TypeScript 和 Excalidraw 编辑器。本机 Node 服务通过 Pi SDK 连接模型网关。项目可独立安装，所有画布模块和构建所需文件都在本仓库。

## 本地运行

需要 Node.js 24 或更高版本。

```sh
npm ci
npm run dev -- --port 4776
```

打开 [本地画布](http://127.0.0.1:4776)。首次进入会看到一张可以直接编辑的示例画布。左上角点画布名，可创建空白画布、使用模板、重命名、复制和导入。

```sh
npm run build
npm start
```

构建产物位于 `dist/`，可由静态 Web 服务器提供。浏览器测试使用生产构建。首次测试前运行 `npx playwright install chromium`。也可指定已有的 Google Chrome。

```sh
npm run build
npm test
# 使用本机安装的 Chrome
PLAYWRIGHT_CHANNEL=chrome npm test
```

## 组件和工具

| 类别 | 当前支持 |
| --- | --- |
| 可摆放的画布对象 | 便签、独立文字、思维导图、图片、文档或音视频附件、矩形、箭头连线、自由笔迹、区域（框）。多个对象可编组。 |
| 工作区面板 | 我的画布与模板、画布对话、文件夹（含 Agent 视图与版本历史）、大纲编辑器、资料整理与导图预览。 |
| 创建和绘图 | 便签、导图、添加文件、整理资料；选择与框选、平移、画笔、箭头、矩形、文字、区域、橡皮擦。 |
| 对象编辑 | 拖动、复制、删除、便签换色、编组、图层顺序；导图支持编辑、折叠、展开以及分支吸附、重排和跨图移动。 |
| 画布视图 | 触控板与鼠标手势、缩放、恢复 100%、定位全部对象、沉浸模式。 |

左侧打开画布库、对话、文件夹和大纲。右侧常驻组件和绘图工具，组件可点击或拖到指定位置。底部视图栏管理手势、缩放、定位画布和沉浸模式。触控板模式拖动空白处框选，双指平移。鼠标模式拖动空白处平移，滚轮缩放，按住 Shift 拖动框选。

## 试玩

- **自由画布**支持便签、文字、文件、图片、画笔、连线、区域、拖动、框选、缩放和撤销。单击或按住一个对象时，它会盖到其他对象上方；松手后保留顺序。右键空白、便签、思维导图会出现相应操作。
- **思维导图**支持动画折叠、展开、拖动分支调整位置或父级。选择工具下，从画布或导图的留白处拖出选框，可以批量选中子节点。按 Delete / Backspace 或右键「删除选中分支」可一次删除选中的分支，撤销后恢复。从左侧导航打开大纲，可以直接编辑同一棵树。
- **整理资料**支持粘贴文字、图片、文档和音视频原件。可在浏览器中提取文本型 PDF、DOCX 和 PPTX，导入 Markdown、A2K 网页采集 JSON 和转写文本。预览大纲后生成导图，并可从导图文件返回原始资料。单个原件上限 32 MB。
- **画布文件夹**把便签、导图映射为 Markdown，图片和附件保留原件。右侧「新建文档」可放置独立 Markdown 文件卡。选中组件后点上方的放大图标，或双击文件卡、便签和导图主题，即可从原位置放大进入文档；返回时回到相同位置。便签的首行作标题，后续 Markdown 保存在正文。导图主题的文档可以编辑这一支的大纲或 Markdown，点「思维导图」回到原节点。图片、图形和附件也可以记录 Markdown 正文，附件原件单独保留。可以搜索、预览、改名、移动和下载文件。文件修改自动进入历史，支持单文件恢复。命名快照可以打开为独立画布。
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


## Pi SDK 接入

[Pi 适配器](integrations/pi/index.mjs) 使用官方 SDK 的 `createAgentSession` 和 `customTools`。Node 宿主为一次会话提供绑定到同一张画布的七个方法。网页通过同源 WebSocket 调用本机服务。服务只返回模型名称和标识，推理凭据保存在本机配置目录。

1. 会话创建时，适配器先调用一次 `list({})`，将这一页目录作为结构化 JSON 放进独立的上下文消息。系统提示只描述读取和写入规则。
2. 模型侧的 `canvas_read` 默认返回元数据；`scope: 'outline'` 读取导图直属分支，`scope: 'content'` 分段取正文，`scope: 'source'` 取原件。七个模型工具与上表对应，统一加 `canvas_` 前缀。
3. 模型调用 `canvas_create` 时必须给出名称、用途、类型、内容。整理已有资料时传回来源引用及其 `etag`；文件有变动时需要重新读取。之后可按 `source` 和 `sourceRevision` 还原引用时的原文。

以下过程在浏览器工作区即可试用，Pi 工具使用相同的创建逻辑。示例中的文件路径替换为实际资料。

```js
const workspace = window.thinkshaper.workspace('资料整理')
const source = await workspace.read({ path: '访谈原文.md', scope: 'content' })
await workspace.create({
  kind: 'map', name: '上手问题', folder: '访谈整理',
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

在 Mac 的画布对话右上角选择终端图标，选择 Codex 或 Claude Code，然后点击「打开终端」。本机官方 CLI 在自己的登录流程中使用用户的账号，通过 MCP 读取目录、按需展开、创建和编辑卡片。保持画布窗口打开即可继续，断开或切换画布后该次连接失效。网页只显示本机服务已配置的 MaaS 模型。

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

浏览器直接处理编辑、存储、文件读取和下载。文字整理使用可预览的本地规则。Anything2Knowledge 的自动 OCR、转写、知识编译服务和持续同步磁盘目录属于后续集成范围。

资料导入兼容 [Anything2Knowledge](https://github.com/zhangjunmengyang/anything2knowledge) 的网页采集格式。文件视图参考 [Flowith 画布文件系统](https://flowith.io/zh/canvas/file-system/)。画布渲染依赖 [Excalidraw](https://github.com/excalidraw/excalidraw)。
