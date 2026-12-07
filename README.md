# ThinkShaper

面向人的自由画布，也能导出为供工具和 Agent 读取的文件夹。当前版本是可在本机使用的网页版前端原型，使用 React、TypeScript 和 Excalidraw。项目可独立安装，所有画布模块和构建所需文件都在本仓库。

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
- **画布文件夹**把便签、导图映射为 Markdown，图片和附件保留原件。文件视图中的文本编辑会回写画布。可以搜索、预览、下载文件，保存命名版本并打开版本副本。
- **画布对话**支持引用文件、读取大纲和记录便签。会话与画布关联。减号收起面板，左栏重新打开会保留草稿。
- **导出**支持可再次编辑的 `.thinkshaper` 文件、文件夹 ZIP、PNG 和 SVG。浏览器按站点使用 IndexedDB 保存画布和版本，清除站点数据前可以导出备份。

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
