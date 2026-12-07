# 模型适配与迭代

同一份创意意图交给不同图像模型或宿主工具时，需要改写的不是想画什么，而是怎样把意图翻译成该模型响应的表达，以及哪些控制交给接口参数。本文拆开可迁移创意简报与模型参数，说明 Nano Banana 系列与 GPT Image 类模型的实用写法，并建立受控迭代与排错机制。

> **核验边界**：模型型号、价格、分辨率档位、参考图上限、透明通道、外部检索（grounding）与采样参数会随版本变化。调用前以当前宿主工具 schema 与官方入口为准，不把第三方榜单、单价或固定上限当成现行事实。Nano Banana 官方入口：[Google AI Studio 图像生成文档](https://aistudio.google.com/docs/image-generation) 与 [DeepMind Gemini 图像提示词指南](https://deepmind.google/models/gemini-image/prompt-guide/)。

## 1. 可迁移创意简报 vs. 模型与宿主参数

写提示词前先把需求拆成两层：

1. **可迁移创意简报（跨模型复用）**：主体特征、动作状态、环境时间、机位构图、光线方向与质感、媒介材质、必须出现或保留的硬约束。详见 [提示词构建](./prompt-construction.md) 与 [生产简报模板](../assets/production-brief.md)。
2. **模型与宿主参数（绑定当前接口）**：画幅比（`aspect_ratio`）、输出尺寸或分辨率档位、质量档位（`quality`）、参考图字段（如 `reference_images`）、遮罩（`mask`）、透明背景、随机种子（`seed`）与搜索对齐（grounding）。

### 三个常见混淆点

- **正文写画幅不等于设画布**：正文写 16:9 只引导构图，接口支持画幅/尺寸参数时应通过参数设置；无画幅字段的宿主则用构图描述引导并核实实际输出尺寸（必要时裁切）。
- **文字否定不等于 API `negative_prompt`**：正文里的 `no extra text` 只是语义约束，模型仍可能误画。有独立负向参数时按 schema 传；没有时优先用正向描述替代（如把“不要杂乱背景”改为“干净浅灰磨砂背景，无多余陈设”），再把底线写入约束段。
- **相机型号与渲染器名只是语义线索**：写 `Hasselblad X2D` 或 `Blender Cycles` 不会调用真实硬件或渲染引擎，仅借用视觉联想；实际透视与景深取决于机位、距离与虚化描述，不构成真实拍摄证据。

### 宿主工具接入原则

使用宿主图片工具时只传 schema 支持的字段，不臆造 `seed` 或采样参数。Rightoo 的 MaaS 新图走 `generate_image`，改图走 `edit_image` 并传 `image_path`，具体参数见 [图片工具接入](tools.md)。其他宿主使用其实际参考图字段。写清改动项与保留项，不用“生成相似图”冒充修改；保留原文件并产出新版本，品牌图先核对项目现有的品牌规范或色板资料（若有）。

## 2. Nano Banana 系列：叙述流、多图角色与对话迭代

Nano Banana 是 Google Gemini 原生图像生成系列的统称，旗下不同型号在分辨率、参考图上限、视频输入、搜索对齐与速度上各有分工，选用以当前工具 schema 与官方文档为准。

- **完整句子叙述，拒绝标签堆砌**：按“主体特征 + 动作状态 + 环境 + 机位构图 + 光线氛围 + 媒介材质 + 用途约束”组织 1–2 段自然语言。说明用途（如“用于独立咖啡馆门店海报”），用可见事实（阴天窗边散射光、浅景深、杯口锐利）替代 `stunning, 8K, masterpiece`；减少机械堆叠焦段光圈数字。
- **多参考图角色分工**：传多张参考图时显式分配角色，并在光源冲突时指定唯一主光源基准：

```text
Image 1 [主体/身份]：严格保留该人物面部特征、发型与神态。
Image 2 [服装/道具]：只取这件深蓝亚麻围裙的剪裁与布料质感，穿在 Image 1 人物身上。
Image 3 [场景与光线]：使用清晨花店门口的环境和斜射暖光，接触阴影自然融合。
```

- **对话式局部迭代（大体方向已对时）**：延续同一会话，只写变化量并显式锁定保留项（`Replace/Remove/Add/Change/Translate` + 对象 + 目标效果；`KEEP UNCHANGED:` 列出不可动要素）。连续多轮编辑后若画面发糊或漂移，回到干净基准图重新单步编辑。
- **文字与搜索对齐边界**：复杂文字用双步法（先定稿拼写与字数，再引号入图）；小字或易错字符多次仍错则出无字底图后期排字（见 [文字与信息图](./text-and-information.md)）。Grounding 并非全型号支持，可用范围以当前官方文档为准；涉及具体人物、事实或图表数字时须人工核对。

## 3. GPT Image 类模型：五段式标签、两栏编辑与质量阶梯

复杂需求用带标签的分段结构比整段散文更易控边界：

```text
Scene: 地点、时间、天气、背景与环境
Subject: 核心主体与状态
Important Details: 材质纹理、光线方向、机位构图、色彩基调
Use Case: 具体用途（电商主图、海报、界面截图、信息图）
Constraints: 绝不能出现或改变的项（无多余文字、无水印、保留标签拼写）
```

第五段 `Constraints` 用于防止模型自由发挥；含文字时写清引号原文、位置、风格与“仅出现一次”。

### 两栏编辑与高频句式

排错或防漂移时建议每轮聚焦一处明确改动，并重复核心保留项：`Change: [单一改动]` / `Preserve: [身份、姿态、光线、机位、背景、未提及文字]` / `Constraints: [不新增物体、不重排版式]`。

- **换装/换材质**：仅替换外套为深橄榄绿灯芯绒夹克；严格保留面部、体型、姿势、背景与机位，褶皱阴影匹配现有光线。
- **去物补全**：移除左下角塑料袋，用与周围一致的湿润石板纹理补全；其余元素不变。
- **换光/换天气**：仅改为傍晚阴天柔和散射光、地面略带雨后反光；严格保留主体身份、位置与机位。
- **图内翻译**：将图中文字译为简体中文，保持字体粗细、字号层级、色块和排版不变（译后逐字核对残留原文）。

质量与尺寸核验：仅在当前接口 schema 支持 `quality` 时再调整，可从默认档起步，细节或小字不达标再按可用档位单步调高；不把旧版档位、像素倍数或宽高比上限照搬到新接口。请求透明底时，交付前检查文件是否含真实 Alpha 通道而非假棋盘格。

## 4. 自然语言与结构化（JSON）怎么选

JSON 不天然优于自然语言，它只是组织复杂关系的工具：单主体与氛围探索常选自然语言；独立要素较多、多角色或系列批量替换字段时，可选分段标签或精简 JSON；局部改图选简短指令加保留清单。用 JSON 时只留能改变画面的可见字段，删掉统一粘贴的 `8K, masterpiece`，不写死“绝不含文字”或“只能单一焦点”。

## 5. 完整虚构案例：同一意图的双版本写法与局部迭代

> **说明**：以下为**原创虚构案例**，仅演示提示词转写与局部迭代，**未实际生图，不声称实测出片效果**。

**虚构简报**：为独立烘焙品牌“麦野（Maiye）”制作竖版门店海报静物图（3:4 通过接口参数设置）。手绘蓝釉陶瓷杯盛燕麦拿铁，旁放小碟半块焦糖无花果吐司，置于有轻微使用痕迹的胡桃木桌面；清晨左侧斜射暖光拉出柔和长影；杯旁小木牌印 `MAIYE`；上方留约三分之一干净浅米灰墙面供后期排标题。

### 版本 A：自然语言版（适配 Nano Banana）

```text
An editorial tabletop photograph for an independent bakery poster. On a lightly worn walnut wood table, a handmade ceramic mug with matte slate-blue glaze holds an oat milk latte with simple heart-shaped foam. Beside it on a small speckled stoneware plate sits half a slice of toasted sourdough topped with caramelized figs and a light drizzle of honey. A small upright wooden table sign next to the plate displays the word "MAIYE" in clean dark brown sans-serif lettering, appearing exactly once. Shot from a 35-degree high angle, medium close-up, leaving the upper third of the frame as clean, uncluttered warm off-white plaster wall space for typography. Soft early morning sunlight enters from the left, casting long gentle shadows across the wood grain. Natural color grading, crisp focus on mug rim and toast, realistic texture without HDR oversaturation.
```

### 版本 B：五段式标签 / 精简 JSON 版（适配 GPT Image 类或系列替换）

```text
Scene: Quiet bakery table near a morning window, warm off-white plaster wall behind, upper third left clean for headline.
Subject: Matte slate-blue handmade ceramic mug of oat latte beside a small stoneware plate with half a caramelized fig sourdough toast, plus a small wooden sign reading "MAIYE".
Important Details: Lightly worn walnut table, simple foam heart, glossy caramelized figs, 35-degree high-angle medium close-up, soft morning side light from left with gentle long shadows, muted warm palette.
Use Case: Vertical print poster hero visual for an independent bakery.
Constraints: Render "MAIYE" on the wooden sign exactly once, clearly legible. No other text, no extra cutlery or clutter, no HDR gloss, keep upper third clear.
```

```json
{
  "use_case": "Vertical print poster hero visual for an independent bakery",
  "scene": {
    "surface": "lightly worn walnut wood table",
    "background": "warm off-white plaster wall, upper third uncluttered for headline",
    "lighting": "soft early morning sunlight from the left, gentle long contact shadows"
  },
  "subject": {
    "primary": "matte slate-blue handmade ceramic mug with oat latte and simple foam heart",
    "secondary": "small speckled stoneware plate with half a caramelized fig sourdough toast",
    "sign": "small upright wooden table sign displaying exact text 'MAIYE' in dark brown sans-serif"
  },
  "composition": {
    "angle": "35-degree high angle, medium close-up",
    "focus": "sharp on mug rim and fig toast, gentle background falloff"
  },
  "style": "editorial food photography, natural color grading, no HDR oversaturation",
  "constraints": ["render 'MAIYE' once", "no extra text or watermarks", "no extra props", "keep upper third clean"]
}
```

### 局部迭代指令示范（假设首图大体达标）

- **第 1 轮（调色温）**：`Change: Make the morning sunlight slightly cooler and softer so the plaster wall reads as clean warm off-white. Preserve: Mug shape and blue glaze, fig toast, wooden "MAIYE" sign, walnut table, 35-degree angle, upper-third negative space. Constraints: Do not move any object or alter the sign text.`
- **第 2 轮（加局部配饰）**：`Change: Add a folded natural linen napkin neatly under the stoneware plate on the right side. Preserve: Mug, latte foam, fig toast, wooden "MAIYE" sign, lighting direction, shadows, wall negative space. Constraints: Matte linen only; no extra cutlery, no layout shift.`
- **第 3 轮（修木牌拼写）**：`Change: Make the wooden sign read "MAIYE" cleanly in dark brown sans-serif, sharp and evenly spaced. Preserve: Everything else in the image. Constraints: Render "MAIYE" exactly once; no extra text anywhere else.`

## 6. 受控 A/B 试验、失败记录与停止条件

- **排错归因用单变量 A/B**：固定其他内容，只改光线或只升一档 `quality`，判断瓶颈在参数还是描述。
- **跨方向探索允许联动调整**：从写实摄影切到水彩手绘时，光线、边缘与留白应同步改写，不强迫所有探索单变量。

| 失败现象 | 优先排查 | 回退 / 修正动作 |
|---|---|---|
| 面部/手部/产品外形漂移 | 漏写 `Preserve` 或叠加过多轮编辑 | 回到干净基准图重新单步编辑；锁定身份与几何，必要时补清晰参考图 |
| 文字糊、重复或拼错 | 字号过小或未限出现次数 | 提高分辨率/质量档位；用双步法；若继续重试无改善或文字必须精确，转无字底图后期排字 |
| 过饱和、假 HDR 感 | 残留 `stunning, cinematic, 8K` | 删赞美词，改为“自然反差、克制饱和度、无 HDR 锐化感” |
| 透明底变假棋盘格 | 接口或格式不支持 Alpha | 核对 `background` 与 PNG/WebP；不支持则改纯色高对比底后期抠图 |
| 多图合成贴图感 | 参考图光源或视角冲突 | 指定唯一主光源与视角基准，删矛盾风格图 |

### 最小失败记录与停止条件

需要继续迭代或交接时记四行：`目标与当前模型/参数`、`本轮改动`、`失败现象`、`下一步决策`。触发以下任一条即停止原地改词：

1. **同一硬伤重复出现且调整没有改善，或继续尝试已超出任务成本范围**：改补清晰参考图，或把文字/Logo 剥离到后期排版。
2. **超出当前模型边界**（不支持目标画幅、真透明通道或多图参考）：切换支持该能力的模型或拆成底图生成 + 后期合成。
3. **主体与结构已达交付标准、仅剩细微瑕疵**：转局部编辑或常规图像后处理，交付核验见 [导出与质量检查](./export-and-quality.md) 与 [参考图与编辑](./reference-and-editing.md)。
