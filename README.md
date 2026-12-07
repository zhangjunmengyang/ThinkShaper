# ThinkShaper

面向人的自由画布，同时以文件夹的形式供工具和 Agent 按需读取。当前版本是可在本机使用的网页版前端原型，使用 React、TypeScript 和 Excalidraw。项目可独立安装，所有画布模块和构建所需文件都在本仓库。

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

## 试玩

- **自由画布**支持便签、文字、文件、图片、画笔、连线、区域、拖动、框选、缩放和撤销。右键空白、便签、思维导图会出现相应操作。
- **思维导图**支持动画折叠、展开、拖动分支调整位置或父级。在左栏打开大纲，可以直接编辑同一棵树。
- **整理资料**支持粘贴文字、图片、文档和音视频原件。可在浏览器中提取文本型 PDF、DOCX 和 PPTX，导入 Markdown、A2K 网页采集 JSON 和转写文本。预览大纲后生成导图，并可从导图文件返回原始资料。单个原件上限 32 MB。
- **画布文件夹**把便签、导图映射为 Markdown，图片和附件保留原件。文件视图中的文本编辑会回写画布。可以搜索、预览、改名、移动和下载文件。文件修改自动进入历史，支持单文件恢复。命名快照可以打开为独立画布。
- **画布对话**支持引用文件、读取大纲和记录便签。会话与画布关联。减号收起面板，左栏重新打开会保留草稿。
- **导出**支持可再次编辑的 `.thinkshaper` 文件、文件夹 ZIP、PNG 和 SVG。浏览器按站点使用 IndexedDB 保存画布和版本，清除站点数据前可以导出备份。

## Agent 文件视图

点左栏文件夹，打开 **Agent 视图**。首屏显示画布名称、用途和一页文件入口。每项都有稳定引用、名称、类型和短描述。新建画布可填用途；留空时随内容生成。便签取文字摘要，导图取一级分支，目录列直属内容，未解析的媒体标明文件格式。文件详情里的铅笔可修改描述；清空后恢复自动生成。点击文件旁的信息按钮可单独查看描述、来源及版本；点文件夹进入下一层，点导图展开直属分支，点文本分段读正文。右侧数字是本次工具返回的紧凑 JSON 实际字节数。每页最多 1,400 个 UTF-8 字节，包括元信息、路径和游标。模型的分词器决定具体 token 数。

浏览器中的六个工具和文件面板操作同一张画布。社区扩展可以在当前页面调用接口。以下示例使用浏览器控制台。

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
| `write` | `{path, content, description?}` 创建或替换文字。`{path, description, expect}` 单独更新描述，也适用于目录和附件。`{path, from: '文件引用@版本号'}` 恢复历史文件。新卡放到空处。 |
| `edit` | `{path, old, new}` 替换唯一匹配的原文。`replaceAll: true` 替换全部匹配。 |
| `move` | `{from, to}` 改名或移入文件夹，引用 ID 和历史随卡保留。 |
| `delete` | `{path}` 删除文件或文件夹。版本历史可以找回之前的文件。 |

修改已有文件前先用同一客户端读取，也可显式传回读到的 `expect`。版本过期会提示重读。两个窗口各自写成的草稿发生冲突时，可在版本历史里并排选择。采用旧内容会保留其他历史版本。用 `list({path, history:true})` 浏览修改，`read({path, version})` 读取当时的正文。

导出文件夹 ZIP 时，根目录的 `.thinkshaper/canvas.json` 给出画布用途与索引位置，`files.jsonl` 每行记录一个文件的元数据。遇到同名目录时，索引目录追加 `-index`。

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

浏览器直接处理编辑、存储、文件读取和导出。文字整理使用可预览的本地规则。Pi Agent SDK 会话、Anything2Knowledge 的自动 OCR、转写和知识编译服务、持续同步磁盘目录以及 Mac 客户端属于后续集成范围。

资料导入兼容 [Anything2Knowledge](https://github.com/zhangjunmengyang/anything2knowledge) 的网页采集格式。文件视图参考 [Flowith 画布文件系统](https://flowith.io/zh/canvas/file-system/)。画布渲染依赖 [Excalidraw](https://github.com/excalidraw/excalidraw)。
