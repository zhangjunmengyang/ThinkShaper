# 提示词构造

提示词不是关键词堆砌，而是给生图模型的制作简报。核心是把「画什么、给谁用、画面里有哪些可见事实、哪些不能动」讲清楚，让模型把算力花在执行意图上，而不是猜你的意思。

本章聚焦通用提示词的构造、改写、结构化转换与约束写法。风格配方见 [style-control.md](style-control.md)，摄影光影与材质见 [photography-and-materials.md](photography-and-materials.md)，多图参考与局部编辑见 [reference-and-editing.md](reference-and-editing.md)，不同模型接口差异见 [model-adaptation.md](model-adaptation.md)。

---

## 一、先定任务类型与详略档位

### 1. 按任务类型确定写作重心

| 任务类型 | 适用场景 | 提示词写作重心 |
|---|---|---|
| **写实场景 / 人像** | 人物、空间、纪实感画面 | 主体状态、环境逻辑、光线方向、材质肌理 |
| **插画 / 图形风格** | 图标、贴纸、绘本、版画 | 媒介特征、线条与色块规则、配色与留白 |
| **产品 / 商业静物** | 电商主图、包装展示 | 承托表面、反射与阴影、轮廓清晰度、标签可读性 |
| **极简 / 留白构图** | 海报底图、封面、配文视觉 | 明确主体占比与留白区域，少即是多 |
| **含字图 / 信息图** | 封面、海报、流程图、对比卡 | 引号精确包字、字重与层级、模块分区、高对比度 |
| **局部编辑** | 换衣、换背景、改光、图内翻译 | 单点改动指令 + 显式列出 `KEEP UNCHANGED` 保留项 |
| **多图参考 / 合成** | 角色一致、风格迁移、物件置入 | 按编号声明每张参考图的角色与交互关系 |

### 2. 按阶段选详略档位

- **简版（1–2 句）**：快速试方向、看构图。例：`Minimalist poster: matte white background, a single ceramic teacup centered, soft directional shadow from upper left.`
- **标准版（1–2 段或 4–6 行）**：日常主力，覆盖主体、动作、环境、构图、光线与用途。
- **详版（分节或 2–3 段）**：用于主视觉或封面定稿，在标准版上叠加可见微细节。避免超过 200–300 词的无主次堆砌。

### 3. 补全边界

- **用户已写细时**：只做结构整理和去歧义，不擅自加创意设定。
- **用户意图模糊时**：补足用途语境、基础景别、合理光线方向与支撑场景的具体物件。
- **禁止擅自加戏**：不凭空添加未提及的人物、道具、品牌色、广告语或剧情；除非版面需要，否则不强行锁定左右位置。

---

## 把案例原文改成当前提示词

当请求涉及具体画风、复杂版式或多参考图时，先读任务章节列出的案例；用户已有完整提示词、只需改一处时直接改。采用案例时分开提取三类内容：

| 内容 | 怎么用 | 例子 |
| --- | --- | --- |
| 形成效果的关系 | 保留并写进当前提示词 | 双色油墨叠印；纸白作最高亮部；主体固定、背景移动 |
| 题材与业务变量 | 换成当前任务提供的事实 | 主体、产品名、文案、日期、色板、画幅 |
| 来源平台与作者信息 | 留作出处，不混入画面要求 | 模型名、分享链接、平台专用语法、推广内容 |

例如采用 [双色城市剪影](gallery/cases/01cf3babb48280aa.md) 做书店海报，可保留“限定两色油墨、网点密度表现暗部、轻微错位套印”，把建筑剪影换成书摊与读者，并按真实文案预留标题区。需要安静的大留白效果，则改用 [候车场景](gallery/cases/aiboost-gpt-image-risograph-rainy-bus-stop-illustration.md) 的疏密结构；不能只把两条都缩成“复古 Riso 风”。

整理为“本次任务 → 保留的视觉机制 → 替换后的主体与布局 → 改动及保持项”，再按 [模型适配](model-adaptation.md) 转成当前工具接受的输入。原文中的附件占位符不算已上传文件，精确文字和商品标签仍按对应制作路线处理。完整改写见 [案例制作练习](../examples/case-adaptation.md)。

## 二、六大核心要素的具体写法

### 1. 任务动词与用途语境

以明确动词开头（`Create`、`Design`、`Edit`、`Transform`），紧跟**用途语境**，帮模型推断合理的完成度：
- `for a specialty coffee brand campaign` → 克制的材质、布光与商业构图
- `for a children's picture book` → 友好比例、柔和配色与叙事感
- `for a mobile app onboarding card` → 干净轮廓、低噪点与易读层级

### 2. 主体与动作：把抽象词换成可见特征

| 维度 | 模糊写法（避免） | 具体写法（推荐） |
|---|---|---|
| 主体 | a woman | a woman in her 60s in a tailored charcoal wool coat, silver hair tied loosely |
| 动作 | making pottery | leaning forward, smoothing the wet clay rim with her thumb |
| 材质 | shiny metal | brushed stainless steel with subtle hairline scratches and matte edges |
| 颜色 | dark green | deep emerald green (`#0D3D2D`) |
| 位置 | on the right | positioned along the right third, leaving open negative space on the left |

### 3. 空间关系与构图

说清**景别**（close-up / medium / wide）、**机位**（eye-level / low angle / top-down）与**前后景关系**。需要配字时明确留白区域；群像或信息图不强制单一焦点，但要写清**主次层级**。

**关于相机与镜头词**：`wide-angle view`、`shallow depth of field`、`50mm feel` 只能作为**拟真视觉风格提示**，不是物理级光学保证。真正决定透视的是**机位高度、拍摄距离与空间纵深**。

### 4. 光线与氛围

至少交代**光源位置、光质软硬、色温与阴影**：
- 棚拍静物：`single diffused softbox from upper left, soft fill on the right, clean contact shadow beneath the bottle`
- 戏剧氛围：`hard directional afternoon sunlight cutting through window blinds, deep warm shadows`
- 自然柔和：`overcast morning daylight filtering through sheer linen curtains, low-contrast neutral tones`

### 5. 材质、媒介与微细节

先定媒介（摄影、水彩、丝网版画、3D 等），**不要默认全部电影写实**，也不要堆砌 `8K, masterpiece` 这类空标签。高精细度主视觉可按需从 **8 类微细节**中选 2–4 项叠加：
1. **表面磨损**：掉漆木框、金属发丝划痕、铜绿氧化
2. **微纹理**：亚麻经纬纹、风化木纹、陶土颗粒、皮肤自然毛孔
3. **大气微粒**：光束浮尘、热饮细蒸汽、玻璃雨滴
4. **高光折射**：金属边缘高光、玻璃焦散光斑、湿石板反光
5. **织物垂坠**：袖口折痕、厚羊毛垂坠感
6. **接触阴影**：杯底与杯垫交界深影、墙缝环境遮蔽
7. **环境反射**：湿润路面建筑倒影、器皿映出的窗光色温
8. **动势线索**：微风衣角、倾倒凝固水滴、轻微动态模糊

### 6. 文字与世界知识锚点

- **图内文字**：用双引号精确包字，交代字重、颜色、位置与对比度。短词组更稳；文案较长或含生僻字时采用**两步法**（先定文案再排版生图），仍错字则回退为「无字底图 + 后期排字」。提示词正文可用英文，仅引号内保留目标语言。
- **世界知识锚点**：用时代/地点（`1957 Havana afternoon`）、文化媒介（`woodblock print`）或流派作高层定调，再配具体细节。有意混搭风格时须写清**主次分工**（如「版画平涂色块 + 现代极简网格留白」）。

---

## 三、自然语言与结构化草稿的双向转换

自然语言适合叙事场景与光影交互；分节/槽位草稿适合含字海报、信息图与批量系列图。

### 1. 通用分节草稿模板

```text
Task: Create a [TYPE] for [CONTEXT].
Scene & Backdrop: [Environment, surface, background HEX, atmosphere].
Subject & Action: [Subject with specific material details, pose or state].
Composition: [Shot type, camera angle, placement, negative space].
Lighting & Color: [Light direction, softness, color temperature, palette].
Style & Medium: [Medium, texture, mood].
Text (if needed): Line 1 "[EXACT TEXT]" ([style, weight, color, position]).
Constraints: [Positive constraints and invariants].
```

> 画幅比例（如 `16:9`、`3:4`）与分辨率需通过接口参数设置；写在正文里只起构图提示作用。

### 2. 参数化模板与色彩覆盖

系列图保持槽位顺序不变，只替换 `{name, default="..."}`：

```text
Scene: {location, default="matte travertine table near a sunlit window"}
Subject: {product} on {surface, default="unbleached raw linen cloth"}
Lighting & Detail: {lighting, default="soft morning light from left"}, {key_texture}
Use Case: {use_case, default="e-commerce hero shot"}
Constraints: {constraints, default="clean background, natural contact shadow, no extra props"}
```

换配色时遵循**色彩覆盖、媒介保留**：用新调色板（附 HEX）替换背景色、主色与强调色，保留原有媒介质感与排版规则。

- **结构化 → 自然语言**：将 `Scene → Subject → Composition → Lighting → Style` 连成 1–2 段句子，去标签，末尾保留 `Text` 与 `Constraints`。
- **自然语言 → 结构化**：划出不变骨架（媒介、光源、构图），把变化项抽成 `{variable}`。

---

## 四、正向场景约束与排除项的互补写法

优先把否定改写成正向状态：
- `street with no cars` → `empty, quiet street with open asphalt`
- `no clutter` → `clean, uncluttered minimalist background`
- `no blur` → `sharp focus, crisp edge details`

以下三类场景需用显式排除/保留项互补：
1. **局部编辑防漂移**：写清只改什么 + `KEEP UNCHANGED`，每轮重复。
2. **防模型惯性补料**：如版画写 `flat color blocks; no smooth gradients`；去标志写 `plain unbranded fabric, no logos`。
3. **多图参考边界**：按编号锁定来源，如 `Image 1: product shape (keep identical); Image 2: lighting mood only`。

---

## 五、完整虚构案例：从短句到可交付简报

> 以下为**原创虚构文字示例（未实际生图）**。

**1. 原始短句与边界**：给虚构茶饮品牌「山雾茶室」画秋季新品焙茶竖版海报，带标题「秋雾焙茶」。补足容器、桌面、秋光与留白；不擅自加价格、二维码或人物。

**2. 标准自然语言版**：
```text
Design a vertical editorial poster for an independent tea house's autumn launch.

A freshly brewed roasted hojicha tea in a hand-thrown dark stoneware cup rests on a weathered dark walnut table. Fine wisps of steam rise from the amber tea, with a small dish of roasted tea leaves beside the cup and one dried maple leaf near the lower left.

Slightly elevated three-quarter angle against a clean matte dark plaster wall (#2B2623) in soft focus, leaving generous negative space in the upper third. Warm low-angle autumn afternoon sunlight enters from the left, catching the steam and casting a soft elongated shadow with a crisp contact shadow beneath the cup.

Typography: centered in the upper third, render "秋雾焙茶" in refined Song-style serif, warm ivory (#F5EFE6), high contrast. Below it in smaller wide-tracked lettering, render "AUTUMN ROASTED TEA" in muted gold (#C8A97E).

Natural editorial food photography, tactile ceramic and wood textures, warm muted earth palette, no extra props or logos.
```

**3. 结构化参数模板（系列复用）**：
```text
Task: Design a vertical editorial poster for an independent tea house's seasonal launch.
Scene & Backdrop: Weathered dark walnut table, matte plaster wall ({bg_hex, default="#2B2623"}), generous negative space in upper third.
Subject & Action: {drink_desc} in {vessel, default="hand-thrown dark stoneware cup"}, {steam_or_ice, default="fine wisps of steam"}, paired with {garnish, default="a small dish of tea leaves and one dried maple leaf"}.
Composition: Slightly elevated three-quarter angle, subject in lower-middle third.
Lighting & Color: {lighting, default="warm low-angle afternoon sunlight from left, crisp contact shadow"}.
Text: Line 1 "{headline}" (serif, {title_hex, default="#F5EFE6"}, upper third); Line 2 "{subtitle}" (small sans-serif, {sub_hex, default="#C8A97E"}).
Constraints: Verbatim text only, no extra props, no watermarks.
```

**4. 单步定向修改（80% 满意时）**：
```text
Change only the background wall to warm limestone beige (#E6DDD0), shift "秋雾焙茶" to deep espresso brown (#2C221E), and "AUTUMN ROASTED TEA" to muted bronze (#7A6248) for high contrast.
KEEP UNCHANGED: stoneware cup, tea, steam, walnut table, tea leaves, maple leaf, camera angle, and left-side afternoon lighting.
```

---

## 六、常见失败诊断与回退

| 失败现象 | 常见原因 | 修正 / 回退动作 |
|---|---|---|
| 画面像拼贴、光影乱 | 逗号标签堆砌，缺空间与光线因果 | 改写为完整句子，明确单一主光源与承托关系 |
| 画面杂乱、多出杂物 | 提示词过长或否定词触发干扰物 | 微细节控在 2–4 项；否定词改正向描述 |
| 文字错字或漏笔画 | 文案过长、对比度弱或一步想文案+排版 | 缩为核心词并加引号；两步法；仍不稳则出无字底图后期排字 |
| 改图后主体变形 | 未写保留项或单轮改动过多 | 单步单改，每轮重复 `KEEP UNCHANGED` |
| 画幅总是方图 | 只在正文写比例，未设接口参数 | 在接口参数中设置 `aspect_ratio`（见 [model-adaptation.md](model-adaptation.md)） |
| 风格互相打架 | 无意图混搭冲突流派 | 锁定主媒介；有意混搭时写清各自负责的维度 |

项目级生产简报模板见 [../assets/production-brief.md](../assets/production-brief.md)。
