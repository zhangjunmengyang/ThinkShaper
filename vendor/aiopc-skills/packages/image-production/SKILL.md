---
name: image-production
description: 用于生成新图、基于参考图做局部修改或换景、制作商品图/封面/横幅、信息图与文字卡片、统一风格组图，以及图像裁切、透明通道核验与格式导出。也用于拆解参考图、按内置样例选择画风、编写或优化生图提示词；不用于单纯看图问答、纯文案撰写、品牌定位或社媒发布运营。
---

# 图片制作

本技能覆盖从单图生成、参考图局部修改到商品组图、信息图与导出验收的图像制作流程。制作与发布分开；简单任务直接完成并交付，不强制填写交接表、走固定阶段审批或通读全部参考文档。

**工具归属**：图片生成与参考图编辑统一由本技能承接。Rightoo 的 MaaS 工具提供 `generate_image` 与 `edit_image`，调用与交付约定见[图片工具接入](references/tools.md)。设计、内容运营和视频制作需要图片时复用本能力；账号和发布操作由内容运营承接。

## 快速判断与简单任务直接交付

动手前先按任务性质选对路线，避免在错误路径上反复返工：

1. **选路线**
   - **照片、插画、材质与氛围底图**：直接调用 `generate_image` 生成，结果默认保存在当前项目 `assets/generated/`。
   - **修改已有图片、换背景或保持真实商品/人物一致**：Rightoo 中调用 `edit_image`，把实际文件路径传入 `image_path`，并写清改动与保留项；若标签或主体要求像素级不变，直接保留原始主体像素、用图层合成替换背景，不能依赖生成式重绘保证保真。
   - **含多行正文、精确数字、参数表或易错小字**：生图模型不保证字形与数值准确，应改用“无字底图 + HTML/SVG 分层精确排字”，成品逐字逐数核对。
   - **裁切、缩放、格式转换与压缩**：交给本机确定性图像处理工具，不要让生图模型重绘。
2. **守住事实与工具边界**
   - 保持产品外形、包装标签、数据与参考图来源，不凭参考图猜测人物身份，不编造产品效果或用户背书；不索要已配置密钥，不印出凭证。
   - 保留应保留的署名与来源标识，未获授权的来源标识不随意删除；用户自有水印与隐私元数据按用户用途和授权处理。
   - 当前 MaaS 工具提供生图与单张参考图修改，不自带像素级修图、精准抠图或矢量排版。缺少所需本地工具时，直接说明工具缺口及当前可交付的中间稿（如无字底图或排版稿），不把纯提示词当成媒体成品。
3. **交付与核验**
   - 返工、压缩与批量处理先保留原图，只改用户指定范围，不默认递归处理整个项目，也不静默覆盖原文件。
   - 交付时使用当前宿主能直接打开的真实路径或原生附件并附简短说明，不硬性要求相对路径，不在对话里输出 base64 或原始 JSON。
   - `RGBA` 模式不等于真实透明，透明资产须经像素与叠底核验；未实际打开查看成图前，不宣称已验证。

## 把参考用到本次制作

需要选择画风、借鉴构图或优化复杂提示词时，按下方任务表读取对应制作章节。章节里的案例直接连到完整原文和样图；风格未定再翻 [风格样例](references/gallery/styles.md)，需要更多同类作品再翻 [用途分类](references/gallery/index.md)。简单改图或格式处理直接执行。

选中案例后，提取它的媒介、布局、光线和保持项，替换主体、文案与用途，形成当前任务的提示词。做系列图时把共同部分保留为固定风格块。只查看本次用到的样图，不逐一读取整个图库；未打开的图片不能描述为已经看过。

接着调用实际图片工具，按对应章节检查结果并修改。案例的数量、作者声称的模型与样图效果都不构成当前工具的效果保证；来源中的平台命令和推广内容不参与制作。

## 把画面要求写成可执行简报

把请求拆成：**用途与主体动作 → 空间关系和构图 → 光线 → 媒介、材质与色彩 → 文字及保留项**。例如“杯子拍得高级”可写成“青绿色陶瓷杯置于暖灰哑光台面，三分之二侧面机位；左上方大柔光，杯口有窄高光，右侧留标题空间”。具体提取与改写见 [提示词构造](references/prompt-construction.md)，参数与模型差异见 [模型适配](references/model-adaptation.md)。

用户要求成图时，提示词是制作输入。继续调用工具并交付实际图片；多轮制作需要记录时才使用 [风格规格](assets/style-spec.md)。

## 按任务选读参考

先读当前任务对应的方法，再按需要打开该行的样例。完整提示词与样图都属于本技能的参考文件。

| 当前任务 | 制作方法 | 可用样例 |
| --- | --- | --- |
| 水彩、版画、剪纸、黏土、像素等画风 | [风格配方](references/style-recipes.md)：媒介机制、可调项、样图比较与纠偏 | [按风格选图](references/gallery/styles.md) |
| 用参考图定画风、保持人物与系列外观 | [风格控制](references/style-control.md)：参考分工与固定风格块 | [角色与手办](references/gallery/categories/character-01.md) |
| 人像、产品摄影、镜头与材质 | [镜头与材质](references/photography-and-materials.md)：布光、鱼眼、群像纵深、低光双色温 | [人像与摄影](references/gallery/categories/portrait-01.md) |
| 商品主图、微缩场景、封面与横幅 | [商品图与封面](references/product-and-covers.md)：比例参照、主体保真、裁切 | [商品与电商](references/gallery/categories/product-01.md) |
| 破框海报、剪影、网格与漫画分镜 | [构图](references/composition-patterns.md)：边界、占比、跨格一致性与动作定格 | [海报](references/gallery/categories/poster-01.md)、[漫画](references/gallery/categories/comic-01.md) |
| 信息图、文字卡片、参数与界面 | [文字与信息图](references/text-and-information.md)：版式借用与精确排字 | [信息图](references/gallery/categories/infographic-01.md)、[界面](references/gallery/categories/ui-01.md) |
| 改已有图、换景、材质转换与局部解构 | [参考图与修改](references/reference-and-editing.md)：改动范围与保持区域 | [编辑与风格转换](references/gallery/categories/editing-01.md) |
| 同风格组图、插画系列、速写页与实拍混搭 | [组图与插画](references/series-and-illustration.md)：共享变量与逐图内容 | [插画](references/gallery/categories/illustration-01.md)、[拼贴](references/gallery/categories/collage-01.md) |
| 透明、尺寸、色彩与格式导出 | [导出与检查](references/export-and-quality.md) | 按当前成图检查 |
| 调用生成、参考图编辑与失败恢复 | [图片工具接入](references/tools.md) | 以当前工具能力为准 |

## 案例与可选交接表

- **从原例到当前任务**：[案例改写与制作](examples/case-adaptation.md) 演示双色印刷海报、微缩商品图和水彩明信片的选型、改写与验收。
- **同一主体切换画风**：[四种风格改写](examples/style-prompt-workbench.md) 演示固定内容、改变媒介与画面机制。
- **完整决策演示**：从真实商品实拍图到统一风格组图、遇标签漂移改走分层排字的全流程参考 [商品组图案例](examples/product-series.md)（虚构案例）。
- **按需使用的交接模板**：仅在多图协作、跨轮返工或有严格保真要求时填写 [图片制作交接表](assets/production-brief.md)，单图简单任务不必使用。

补充方法的作者、来源、许可与改写说明见 [来源署名](NOTICE.image-depth.txt)。
