# 生成与改视频

生成视频适合补足难以实拍的画面，但不是所有镜头的默认解法。动手前先判断该不该生成、该用哪种模式，以及当前环境是否真的具备对应能力。

## 什么时候该生成，什么时候该实拍或录屏

- **优先实拍或录屏**：手头已有真实产品、真实场地、真实软件界面，或需要建立观众信任的真人口播，直接实拍或录屏（见 [拍摄与录屏](capture.md)）。强行用 AI 生成真实产品和界面，容易出现包装变形、文字错乱，反而削弱可信度。
- **适合使用生成**：无法实拍或拍摄成本过高的空镜、抽象概念示意、用来衔接节奏的短切镜（cutaway），以及前期的低成本概念验证。
- **把生成片段当原始素材**：生成模型单次时长有限，稳定度也受限于镜头复杂度。不要指望一次生成整条成片，通常应拆成短镜头分别生成，再进入后期剪辑、调色与配音。

## 四种生成与修改模式的区别

不同模式解决的问题不同，可控性差异也很大：

1. **文生视频（T2V）**：仅靠文字生成画面。适合纯氛围空镜和前期概念探索，但人物身份、产品包装和构图最容易漂移。
2. **图生视频（I2V / 首帧驱动）**：先用一张确定的图片锚定构图、主体外观和光线，再让模型负责“怎么动”。需要稳定人物、产品或场景时，优先走首帧驱动，而不是纯文生。
3. **参考动作 / 多模态参考（图 + 参考视频 / 音频）**：用参考图锁定主体身份，用参考视频驱动动作或运镜，用参考音频控制声色或口型。多参考混用时必须明确各自职责并在提示词中区分指代，避免把风格反差过大的参考塞进同一镜头。
4. **生成式局部修改（改背景、换装、风格化）**：在已有视频上做定向变更。风险在于改动会连带破坏原有动作和人脸稳定性，因此更依赖约束“不变的部分”。

**当前 Rightoo 能力边界**：MaaS 的 `wan3.0-video` 入口目前只接入异步文生视频，未接入首帧、参考动作迁移、视频局部重绘、自定义音轨或时长参数（调用与恢复见 [视频工具接入](tools.md)）。图片工具可以准备图片素材，但不能据此宣称当前视频接口支持图生视频。遇到不支持的模式时，明确说明工具缺口，交付可迁移的镜头简报、首帧图或拆段方案，不把提示词当成已完成的视频成品。

## 按镜头目的选用案例

先确定主体要怎么动、镜头要怎么动，再选相应原例。通常读一两条完整提示词即可；只有需要判断实际运动时才打开原片，预览图只能帮助判断构图与外观。

| 镜头目的 | 本章方法与原例 | 改写时保留什么 |
| --- | --- | --- |
| 主体稳定、环境高速后掠 | [锚点跟拍](#锚点跟拍与背景视差)、[纸袋原例](gallery/cases/aiboost-kling-paper-bag-locked-tracking.md) | 锚点画面位置、近中远景视差、速度反馈 |
| 空间逐步展开、跨镜头叙事 | [时间码分镜](script-and-storyboard.md#时间码分镜与跨镜状态)、[纸城市](gallery/cases/aiboost-seedance-paper-city-first-fold.md) | 每镜动作终点、尺度变化、材质与位置继承 |
| 产品特写到使用场景 | [转场制作](editing-timeline.md#质感匹配与形变转场)、[护肤品原例](gallery/cases/aiboost-seedance-fermina-skincare-splash-commercial.md) | 共同质感、切换位置与产品外观 |
| 多角色跳舞、群体动作 | [多角色控制](#多角色编舞与数量控制)、[动物舞蹈](gallery/cases/aiboost-seedance-five-animals-tiger-dance.md) | 角色清单、数量、领舞时段与空间位置 |
| 冻结、环绕、倒流 | [运动规则](#冻结与倒流的运动规则)、[餐厅原例](gallery/cases/aiboost-seedance-diner-frozen-time-rewind.md) | 谁冻结、谁继续动、倒流回到哪个状态 |
| 参考动作配独立角色外观 | [素材分工](#参考图与动作视频分工)、[打斗原例](gallery/cases/aiboost-kling4-fight-choreography-from-reference-video.md) | 视频管动作、图片管外观，先核对工具支持 |

没有接近的案例时再翻 [用途分类](gallery/index.md)，不用为了匹配案例改变任务本身。来源型号、时长、`@Image` / `@Video` 语法须换成当前工具支持的参数与真实附件；照搬长提示词不代表支持同样的镜头数或时长。

## 写工具无关的简报与提示词

不要把提示词和某个具体模型绑死。先整理一份工具无关的镜头简报：主体、动作、场景、光影氛围、景别与运镜、音频方案（原生音效还是后期配音）以及必须保持不变的要素（可记入 [视频制作交接表](../assets/production-sheet.md)）。

- **图生视频提示词**：运动与运镜动词前置，集中描述画面接下来发生什么变化（动作轨迹、推拉摇移、光影变化），不要大段复述首帧里已经画清楚的静态内容；同时显式写明保持目标（如人物面部、产品包装与背景几何保持稳定）。
- **生成式修改提示词**：把“保持项”（面部、姿态、口型、构图、原有镜头运动）写在修改指令之前。每次只做单一方向的修改（例如只换背景或只换装），不要把换背景、换装、改光影堆在一条指令里。只有需要迁移具体外观或包装时才传参考图，通用风格化不盲目加图。

## 参考图与动作视频分工

**绑定案例**：[aiboost-kling4-fight-choreography-from-reference-video](gallery/cases/aiboost-kling4-fight-choreography-from-reference-video.md)、[aiboost-h3-anime-football-player-stats-ui-animation](gallery/cases/aiboost-h3-anime-football-player-stats-ui-animation.md)

两案均整理时未查看其静态预览，代表参考生视频的「极简分工」与「极密锁定」两极：

- **极简分工（打斗迁移）**：仅两句话——`Use @Video 1 as the reference for the fight choreography and attack timing. Use @Image 1 and @Image 2 as the references for the character designs.` 每份素材只领一个职责，不写多余形容词干扰参考权重。
- **权威图明确约束 + 音效分轨（动漫球员 UI 开场）**：第一句把 `@[ref img]` 声明为唯一视觉权威，要求只做动画不重设计；全片锁定正视静态机位（无运镜、无裁切、无透视变形）；按 5 个时间段逐项驱动扫描线揭示、线条绘制、总分跳至 92、属性条依次填充并微闪、雷达图展开、技能卡点亮、最终稳态呼吸；末尾单列 `Audio:`，精确写出 `low electronic boot hum, delicate scanning ticks, short confirmation tones as values lock, rising airy wind around the ball, soft cloth movement, and one refined completion chime. No dialogue and no music.`
- **可换变量 / 应保留的关系**：打斗视频可换舞蹈/滑板参考视频；UI 权威图可换仪表盘、电商数据卡、产品拆解图。UI 动效必须明确约束静态正视机位与既有文字数字不变，且把音效拆成「底噪 + 动作触发音 + 完成提示音」，明确是否禁用对白与配乐。
- **下一轮修改与失败诊断**：若 UI 文字乱码或被重新排版，应强化 `Animate this exact screen without redesigning it. Keep every label and number fixed once revealed`。**失败诊断——参考视频动作没跟上、角色脸崩**：常见于在极简分工提示词里又塞进大量冲突的动作描述，覆盖了 `@Video 1` 的节奏。

> **改写示例，未出片测试**：以 @[参考图] 为唯一视觉权威，严格保留原有产品参数界面、字体、图标与竖屏构图，只做动效不重新设计，全片固定正视机位无运镜。0–2 秒：暗灰底色由上至下扫过微弱青色扫描线，显露机身轮廓与边框。2–6 秒：三项核心数值快速滚动并准确停在原图数字，进度条依次从左向右平滑填满并轻闪一次。6–8 秒：界面进入稳定待机状态，所有文字清晰不动。音效：低沉启动嗡鸣、细碎扫描滴答声、数值锁定时的清脆提示音，无对白、无背景音乐。

采用这类案例前，先按当前工具文档确认是否支持动作视频、多个参考图和原生音频。来源里的 `@Video`、`@Image` 是占位写法。精确 UI 数字与文字须用 [程序化视频](programmatic-video.md#把参考动效转成确定时间线) 落地，不能靠加强“保持不变”的提示词保证。

## 首帧、角色、镜头运动与分镜拼接

- **先定首帧再动起来**：需要精确呈现产品外观或固定场景时，先用真实照片或图片修改工具把首帧处理干净，再作为首帧传入视频生成。务必先检查首帧里的文字、标签和结构，避免把原图瑕疵带进动态画面。
- **单镜头单一主运动**：一个生成镜头只安排一个主运动节拍（例如“人物缓缓抬头”或“镜头缓慢左移”）。同时叠加复杂人物动作与大幅运镜，最容易引发画面扭曲。
- **跨镜头角色与场景连续**：多镜头涉及同一人物或产品时，尽量为每个分镜准备风格和外观一致的首帧锚点，不要指望纯文字在多次独立生成之间自动保持同一张脸或同一件物品。
- **拆段生成与后期拼接**：长内容按 [脚本与分镜](script-and-storyboard.md) 拆成独立短镜头，每个镜头预留少量起止缓冲画面，方便在 [选段与剪辑](editing-timeline.md) 中掐头去尾。多数生成片段不含可用的成片音轨，旁白、音效与字幕应在后期统一处理（见 [声音 字幕与章节](sound-and-captions.md)）。

## 锚点跟拍与背景视差

**绑定案例**：[aiboost-kling-paper-bag-locked-tracking](gallery/cases/aiboost-kling-paper-bag-locked-tracking.md)、[aiboost-kling-eagle-pov-steppe-flight](gallery/cases/aiboost-kling-eagle-pov-steppe-flight.md)

整理时对 [aiboost-kling-paper-bag-locked-tracking](gallery/cases/aiboost-kling-paper-bag-locked-tracking.md) 静态预览的观察显示：低机位下放大的手与牛皮纸袋占据前景，人物头部在边缘裁切，街道退在后方；该预览仅核对构图，无法证明播放时镜头持续锁定纸袋。[aiboost-kling-eagle-pov-steppe-flight](gallery/cases/aiboost-kling-eagle-pov-steppe-flight.md) 整理时未查看其静态预览，以下仅据文本对比两者：前者把镜头刚性锁在手持外部道具上，后者锁在金雕头部形成第一人称 POV。

- **控制效果的关键句法**：纸袋案写 `rigidly locked to the bag with precise tracking — the bag stays centered and stable while the world rushes past`，再补 `arm pumps hard`、`whitening knuckles`、`paper creasing and vibrating from speed`；金雕案写 `Camera locked to the eagle’s head — stable forward motion, no jitter`，并用 `Wings and feathers visible at the frame edges` 与 `Strong ground parallax below: winding rivers, open valleys, rocky peaks` 制造速度感，限定 `natural motion blur from speed only, continuous shot, no cuts`。
- **可换变量 / 应保留的关系**：锚点可换为快递箱、车把、滑翔伞头盔；环境可换为隧道、集市、雪坡。复用这一配方时保留「清晰锚点轮廓 + 画面边缘/前景参照 + 具纵深地标的背景视差」，背景若是纯色空墙则锁定感失效。
- **下一轮修改与失败诊断**：若锚点晃动，把「更稳」改为写明锚点固定位置（建议起点：居中偏下 1/3、单镜 5–8 秒、广角感）并禁手持抖动。**失败诊断——锚点漂移且背景糊成一片**：常因同时写了强手持震动与刚性锁定，或背景缺近中远景层次。

> **改写示例，未出片测试**：低机位广角跟拍，镜头刚性锁定在骑行者紧握的铝合金车把与码表上，车把始终稳居画面中下 1/3 处，两侧柏油路与行道树高速向后掠过。半指手套发力控车，袖口在风中高频抖动，仅保留速度带来的自然动态模糊，无手持晃动，一镜到底无剪辑。

## 冻结与倒流的运动规则

**绑定案例**：[aiboost-seedance-diner-frozen-time-rewind](gallery/cases/aiboost-seedance-diner-frozen-time-rewind.md)

本案整理时未查看其静态预览，仅据文本拆解。30 秒特效能立住，靠四步递进：

1. **高辨识度环境铺垫**：镀铬高脚凳、红卡座、霓虹、棋盘格地板与具体道具（奶昔、蛋培根托盘、满壶咖啡），让后续冻结有足够参照物。
2. **二元冻结规则**：撞击峰值写 `Time locks completely at the peak of the spill. Every face freezes in pure shock. Only the girl at the counter keeps moving`，把唯一例外主体单独拎出。
3. **360° 环绕展示体积再平滑倒流**：8–17s 慢速环绕展示悬空咖啡液带与水珠，随后所有液滴、食物与人物平滑倒流回精确初始站位。
4. **微小干预改写因果**：17–24s 倒流落位后，女孩抬两根手指唤服务员，避开碰撞；24–30s 极近景微笑收尾。

- **可换变量 / 应保留的关系**：场景可换雨夜花店、实验室；事故可换花瓶坠落、书架倾倒。复用这一配方时保留「飞散液体/颗粒作空间标尺」「环绕时仅移动元素带动态模糊（`perfect motion blur only on moving elements`）」。
- **下一轮修改与失败诊断**：单次 30 秒易错位，建议起点缩为 10–12 秒（前半撞击冻结+半圈环绕，后半倒流回位）。**失败诊断——画面彻底卡死，连镜头和主角一起冻住**：漏写了摄影机继续平滑环绕与例外主角匀速运动。

## 多角色编舞与数量控制

**绑定案例**：[aiboost-seedance-five-animals-tiger-dance](gallery/cases/aiboost-seedance-five-animals-tiger-dance.md)

本案整理时未查看其静态预览（注意：来源标题写「五只猫和一只老虎」，而提示词正文明确是五只动物——橘猫、白猫、黑白猫、三花猫与一只孟加拉虎；改写时务必以正文清单为准，避免数量矛盾）。

- **控制效果的关键句法**：4:3 画幅 + 极简白色未来感房间与反光灰地板减少背景干扰；按 3–4 秒切分领舞与群舞节拍（全员后拉 → 齐转身橘猫抬爪 → 白猫三花摇摆 → 全员侧步 → 老虎独舞 → 橘猫独舞 → 加速齐舞 → 推近定格）；末尾单设 `STRICT RULES`：`Keep exactly five animals throughout the video. Do not change their fur colors or identities. No humans, no clothing, no extra animals, no deformed paws, no duplicated bodies, no morphing, no sudden teleportation`。
- **可换变量 / 应保留的关系**：角色可换为 3–4 只不同品种犬或木偶，舞台可换极简木地板练功房。复用这一配方时保留「低干扰高对比背景 + 明确的领舞轮换时间段 + 末尾数量与外观锁定」。
- **下一轮修改与失败诊断**：5 个主体同时跳舞易多出肢体，建议起点先用 3 个高辨识度毛色主体测试 8–10 秒。**失败诊断——跳着跳着多出一只动物或毛色互换**：未把每个角色的毛色特征与总数量写进独立防漂移规则。

## 失败排查与迭代调整

- **画面漂移或主体变形**：删减堆砌的修饰形容词，只保留核心动作和保持项；将复合动作拆成两个更短的镜头。若做动作迁移时漂移，检查参考素材中主体占比是否足够清晰。
- **文字、标签或界面出错**：生成视频对小字、精确图标和软件界面天然不可靠。遇到这类镜头，改用实拍/录屏，或在后期用独立图层叠加精确排版，不要反复抽卡赌文字正确。
- **口型或音画不同步**：若目标工具支持配音对口型，先让生成时长匹配音频长度；对口播画面做视觉修改时，优先保留原音轨，避免重生成破坏人声清晰度。
- **迭代节奏**：先用低成本方式验证构图和运动方向，以自己提示词的实际可用出片率为准，再投入高质量生成。
- **异步任务超时或状态不明**：不要直接重新提交以免重复消耗，先按 [视频工具接入](tools.md) 查询原任务状态或恢复结果。

## 合规与授权边界

- 未经本人明确授权，不合成或模仿真实人物的肖像与声音；涉及出镜人物时使用获授权素材。
- 商业使用前核查生成内容的肖像、商标与版权风险。
- AI 生成或生成式编辑的视频按实际用途保留必要的披露说明，不为了伪装成实拍而刻意隐瞒。
