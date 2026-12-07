# 镜头、布光与材质

写实摄影类生图最容易翻车的原因，是把“器材参数”当成“画面结果”。在提示词里写 `85mm`、`f/1.4` 或某个相机型号，本质上是向模型表达**视觉意图**，而不是在调用真实相机或物理渲染器——它既不保证真实的光学计算，也不构成拍摄证据。真正改变出片质量的，是你能否把**机位与距离、光的方向与软硬、材质对光的反应**写成画面里看得见的物理现象。

如果你需要先把整段提示词的骨架搭起来，可先看 [提示词结构](prompt-construction.md)；需要处理整体画风或胶片色调，可配合 [风格控制](style-control.md) 使用。

---

## 镜头、机位与景深控制

### 核心原理：先定机位与距离，再用焦段管视野

透视关系（近大远小、五官是否变形、前后景大小对比）是由**机位和拍摄距离**决定的，不是单靠焦段决定的。焦段主要改变**视野宽窄**；之所以大家常说“85mm 压缩感强、24mm 夸张”，是因为用 85mm 拍半身像时人必须站远，用 24mm 拍半身像时人必须贴近。如果你在提示词里一边写“镜头贴近人脸”，一边写 `85mm`，模型往往会按贴近机位画出广角畸变。

关于“要不要写具体镜头型号和参数”，不同经验里常见两种相反说法：一派认为 `Sony A7IV + 85mm f/1.4` 能锁死虚化，另一派认为写 `50mm / f/2.8` 不如直接写 `shallow depth of field` 稳定。更稳妥的做法是**双写**：用可见结果描述兜底，把焦段和光圈当作风格意图补充，不迷信单一型号名，也不要在同一段里同时堆两三个互相打架的镜头。

### 镜头与景深控制表

| 控制变量 | 试验起点写法（视觉意图） | 画面可见变化 | 常见误区与修正 |
| --- | --- | --- | --- | 
| **机位高度** | `eye-level`（平视）/ `low angle, camera below waist`（低机位）/ `45-degree three-quarter overhead`（45°斜俯拍）/ `top-down flat lay`（90°纯俯拍） | 平视最自然；低机位放大主体气场、拉长前景线条；45°斜俯拍兼顾立体感与桌面信息；纯俯拍弱化纵深、突出平面排版 | 只写 `overhead` 容易在 45° 和 90° 之间摇摆；需要纯平面就明确写 `straight-down 90-degree flat lay` |
| **拍摄距离与透视** | `intimate close-up, subject filling 70% of frame`（近距特写）/ `medium shot from two meters away, natural proportions`（中距平实透视）/ `wide establishing shot`（远景交代环境） | 距离越近，前景物体相对越大、空间感越强；退远拍摄，五官和商品边缘更平直、不易鼓胀 | 想要商品瓶身笔直，却用贴近低机位拍，瓶身会明显上窄下宽；改写为“略退远、平视或微俯、垂直边缘笔直” |
| **焦段观感（视野）** | `wide-angle 24mm look, expansive environment`（广视野）/ `35mm documentary framing`（纪实带环境）/ `85mm portrait look, compressed background`（窄视野、背景干净） | 控制主体和背景各占多少面积，以及背景元素被“拉近放大”的程度 | 把透视变形全归因于焦段；修正：先写清楚站多远、带多少环境，再补焦段观感 |
| **景深与焦点** | `shallow depth of field (f/1.8 feel), eyes tack-sharp, background melted into soft bokeh`（浅景深）/ `deep focus (f/8 feel), entire product and label crisp from front to back`（大景深） | 浅景深把视线锁在局部并隐藏杂乱背景；大景深保住商品全貌、标签和前中后景信息 | 商品拍成 `f/1.2` 极浅景深导致侧面文字或瓶盖糊掉；棚拍商品起点建议用 `f/8 feel` 或明确写 `entire product in sharp focus, background softly separated` |
| **特殊机身/媒介观感** | `medium-format film look, subtle grain`（中画幅柔顺过渡）/ `35mm candid street look`（纪实抓拍感）/ `direct on-camera flash, disposable camera aesthetic`（直闪复古感） | 改变高光过渡、颗粒感和抓拍真实度，但只作为质感参考，不等于真实光学模拟 | 同时写 `Hasselblad medium format` 和 `disposable camera` 会互相抵消；每张图只选一种媒介基调 |

---

## 鱼眼透视与群像纵深

**案例**：[abd0a31f81ab8867](gallery/cases/abd0a31f81ab8867.md)（有已记录的静态样图观察）、[75d09158b19ce76b](gallery/cases/75d09158b19ce76b.md)（仅读过文本）。
[abd0a31f81ab8867](gallery/cases/abd0a31f81ab8867.md) 样图显示高处俯视两名人物、头部相对脚部明显放大、圆形可见区外有大面积黑色暗角，可拆成“俯视夸张透视”与“圆形鱼眼边界”两项控制。[75d09158b19ce76b](gallery/cases/75d09158b19ce76b.md)（仅文本）则把 30 个同角色按前景（贴近镜头、局部遮挡、微失焦）—中景—背景（深景厨房走廊、透视衰减）逐一列动作，并要求“避免对称或网格对齐”。
- **关键句法**：广角畸变与暗角边界分开写；大群像用“前/中/后三层动作清单 + 遮挡关系 + 透视衰减”替代笼统的“很多人”。
- **可换变量 / 配方保留项**：可换空间与人物；复用这一配方时保留“前景局部遮挡与失焦”和“非对称自然散布”。
- **失败诊断与下一轮**：若鱼眼只变圆却无透视夸张，补写“高角度近距俯视，头部与面部明显放大、四肢向边缘弯曲收缩”；若多人场景排成整齐方阵，补写“3–4 名人物贴近镜头边缘局部出画，避免网格对齐”。

## 布光与明暗分离控制

布光是决定画面“像真拍的还是像塑料渲染”的第一变量。不要只写 `good lighting` 或 `cinematic lighting`，至少交代四件事：**主光从哪来、从主体看去光源相对大小如何（尺寸与距离共同决定影子软硬）、暗部怎么处理（补光还是负补光）、主体怎么和背景分开**。

### 布光控制表

| 布光要素 | 试验起点写法 | 画面可见变化 | 典型冲突与修正 |
| --- | --- | --- | --- | 
| **主光方向** | `single key light from upper-left at 45 degrees`（左前上45°）/ `side window light raking across surface`（侧窗掠射光）/ `backlit with sun low behind subject`（低角度逆光） | 45°斜侧主光是常见立体感起点（非唯一最稳）；侧掠光拉出纹理；逆光出轮廓与氛围 | 不写方向易成正面平光；自然光也要定来向 |
| **相对光源大小与柔硬** | 柔光：`large softbox close to subject` / `overcast daylight through nearby frosted window`（相对主体大，影子渐变）<br>硬光：`small or distant directional light` / `harsh noon sun`（相对主体小，影子锐利） | 柔光适合护肤品、人像；硬光强调折射、锋利与戏剧冲突（大柔光箱拉远也会变硬） | 柔硬矛盾会让光影分裂；先定基调再配影子描述 |
| **补光与负补光** | 补光：`white bounce card on camera-right lifting shadows`（右侧白卡补亮暗部）<br>负补光：`black negative fill on shadow side for deep dark edges`（暗侧黑旗吸光，压出厚重边缘） | 补光保住暗部细节（如深色西装、皮肤暗面）；负补光给透明玻璃和浅色陶瓷勾出黑边，让轮廓立起来 | 拍透明玻璃瓶全靠白光包围，瓶身会和白背景融在一起；加一句 `black flags on both sides defining crisp dark edges along the glass` 立刻清晰 |
| **轮廓光与背景分离** | `subtle rim light separating hair and shoulders from dark backdrop`（轮廓光勾边）/ `soft warm glow on background wall behind subject`（背景渐变打亮） | 防止深色头发、深色包装糊进暗背景里，拉开前后空间层次 | 轮廓光写得太强会像劣质抠图发光边；限定为 `subtle rim light` 并指定照在肩线、发丝或瓶肩 |
| **色温与混合光** | `warm 3200K tungsten key vs cool blue ambient shadow`（冷暖对比）/ `cool overhead fluorescent inside, warm red neon spill on one cheek`（夜景双色温） | 用真实环境光源（窗光、台灯、霓虹灯）制造色彩层次，比硬加滤镜更自然 | 两种强色光都打在正脸容易把肤色染脏；指定 `split lighting`，让两种光分居脸部左右两侧，并在鼻梁交汇 |

### 可直接改写的布光片段

- **干净商业棚拍（带立体边缘）**：`Lit by a large softbox from upper-left with a subtle white bounce on the right to keep shadow detail, plus dark negative fill along the sides to carve crisp reflections on the bottle edges; clean contact shadow grounded tightly under the base.`
- **自然窗光纪实人像**：`Illuminated by a single tall north-facing window slightly above eye level to camera-left, with the subject's face turned roughly 45 degrees toward the window so soft Rembrandt lighting forms a gentle triangle of light on the shadow-side cheek, falling off naturally into a dim workshop background.`
- **夜景混合环境光**：`Lit only by practical sources: cool greenish-white overhead fluorescent light from the shop interior on the left side of the face, balanced by warm amber-red neon reflection on the right cheek and wet pavement below.`

---

## 六类高频材质的反射与纹理写法

不要只写物体名称（如 `a mug`、`metal`、`skin`），要写出**它是什么材质、表面是哑光还是亮面、光线打上去是漫反射还是镜面反射、以及微小的真实瑕疵**。适度的不完美（轻微水汽、细小划痕、织物起毛、皮肤毛孔）是去掉 AI 塑料感的关键。

| 材质 | 决定真实感的关键信号 | 试验起点写法 | 常见失真与修正 |
| --- | --- | --- | --- | 
| **玻璃** | 边缘黑线/亮边、折射变形、内部液体透光、表面水珠 | `frosted amber glass with crisp dark edge definition, soft internal refraction of golden liquid, fine natural condensation droplets` | 透明玻璃发灰或隐形：加负补光勾边（`dark edge definition`）和背景微弱渐变；避免写过多杂物导致玻璃映出乱影 |
| **金属** | 拉丝方向、镜面/缎面/做旧氧化、高光条带形状 | `brushed stainless steel with fine horizontal grain, satin specular highlight along the bevel, subtle fingerprint smudges`（或 `patinated brass with worn edges`） | 金属像灰色塑料：明确写出高光形态（`long vertical specular strip`）和表面处理（`brushed` / `anodized matte` / `mirror chrome`） |
| **陶瓷** | 釉面光泽（哑光/半哑/窑变）、胎土颗粒、手工不规则边缘 | `hand-thrown matte stoneware mug, speckled raw clay showing at the unglazed foot, subtle glaze pooling and organic rim` | 陶瓷像 3D 白模：加上 `speckled clay`、`uneven glaze thickness`、`slight wheel-throwing ridges` |
| **织物** | 经纬编织纹理、垂坠折痕、边缘毛羽、掠射光下的起伏 | `heavyweight raw selvedge denim with visible diagonal twill weave, crisp cuff creases` / `unironed oatmeal linen with slubbed texture and soft drape` | 衣服像涂了颜色的橡皮泥：把 `fabric` 换成具体面料名 + `visible weave` + 侧光（`raking side light`） |
| **皮肤** | 毛孔、细纹、肤色冷暖底调、微弱皮脂反光（而非油亮） | `natural skin texture with visible pores, fine expression lines around the eyes, warm undertones, subtle sheen on the nose bridge, no airbrushed smoothing` | 皮肤像蜡像/磨皮过度：避开 `flawless skin`，改写具体的微结构（`pores`、`fine vellus hair`、`weathered knuckles`） |
| **食物** | 表面油润度/酥脆断面、温热蒸汽、新鲜水分、自然碎屑 | `blistered golden-brown sourdough crust with flour dusting, open airy crumb inside, melting butter pooling with glossy specular highlights, faint wisps of steam` | 热食/烘焙发冷发干像模型：避免冷蓝偏色，可写 `warm appetizing color balance` 与湿润/热气信号；冰饮、刺身、冷甜品可按意图保留清冷环境光，重点是食材本色自然不发灰 |

---

## 常见组合冲突与纠偏

生图翻车往往不是某个词写错了，而是两个词在物理上互相打架：

1. **强逆光 + 未交代正面补光** → 主体糊成黑剪影，人脸发灰。  
   **修正**：在逆光场景里明确指定正面反光来源（如 `face lifted by soft warm bounce light from a cream stone wall in front`），并写明 `face well-exposed, not silhouetted`。
2. **极浅景深（如 f/1.2） + 商品全貌/清晰标签** → 瓶身前后虚化，标签文字发糊。  
   **修正**：商品主图改用 `deep focus (f/8 feel)` 或 `entire product and front label tack-sharp, background softly out of focus`，把虚化只留给背景。
3. **高反光玻璃/金属 + 杂乱生活场景** → 瓶身映出扭曲的家具和色块，显得廉价。  
   **修正**：精简背景色域，指定干净的反光面（如 `clean vertical softbox reflection along the left curve`），并限制环境溢色。
4. **热食/烘焙 + 强冷色调/青橙滤镜** → 食材泛青发灰。  
   **修正**：热食/烘焙锁住食物本身自然偏暖显色（`warm neutral light on the food itself, no blue cast on the dish`）；冰饮、海鲜等清冷题材可保留冷调环境，但保持食材本色清透。
5. **强硬光 + 缺少皮肤/表面微纹理** → 画面像硬塑料或廉价 CG。  
   **修正**：硬光会放大表面瑕疵，必须同步写出真实微纹理（毛孔、织物经纬、金属拉丝、桌面划痕），让硬光有东西可照。
6. **贴近机位 + 想要 85mm 无畸变人像** → 机位太近导致额头/鼻子鼓胀，单写 `85mm` 救不回来。  
   **修正**：把机位描述从“贴近”改为“略退远拍摄半身/肩部以上”，再用 `85mm portrait look, natural facial proportions` 配合。

---

## 低光人像的双色温控制

[夜间屏幕光人像](gallery/cases/freestyle-505.md) 的原文把暖色室内灯与冷色手机屏幕分别落在背景、手指和镜片上，并保留噪点与轻微动态模糊（整理时仅拆解文本，未核验样图）。可换人物、场景与屏幕类型，保留光源方向、照亮区域及暗部衰减。

若成图被磨皮、全局提亮成棚拍，优先明确“无闪光灯，屏幕冷光只照亮局部面部和手指，背景保持暗部”，再调颗粒；加噪点本身不能恢复低光照明关系。

> 改写示例，未实测：3:4 竖版夜间中近景，机位略高于视平线。一名戴细框眼镜的编辑伏在深色木桌前，暖黄台灯照亮桌面一角，前方平板的冷白光落在手指、下颌与镜片上。无闪光灯，保留自然低光颗粒与暗部衰减。

## 三个完整原创提示词示范

> 以下三个案例均为**原创虚构文字示例**，未实际运行生图模型验证，用于演示如何将机位、布光与材质落成可执行提示词。不同模型对自然语言与负向约束的响应略有差异，实际使用时可按 [模型适配](model-adaptation.md) 调整措辞。

### 示范一：商品棚拍（哑光黑陶滤杯与磨砂玻璃分享壶）

**设定目标**：电商详情页主图，突出哑光黑陶与磨砂玻璃的材质对比，以及清晰的接触阴影。

```text
Commercial studio product photograph of a minimalist hand-thrown matte black stoneware pour-over coffee dripper resting on a frosted amber glass carafe filled halfway with dark brewed coffee. Placed slightly off-center on a pale honed travertine slab with fine natural pores, against a seamless warm off-white backdrop (#F4F1EC). Shot from a medium distance at a 15-degree slightly elevated angle, 90mm macro lens look with straight vertical lines and deep focus (f/8 feel) so both the dripper ribs and the glass carafe stay tack-sharp from front to back. Lit by a large diffused softbox from upper-left creating a smooth vertical highlight along the glass curve, paired with a black negative fill card on the right to carve crisp dark edge definition along the frosted glass and reveal the subtle matte glaze texture and fine wheel-throwing ridges on the black ceramic. Tight, grounded contact shadow under the carafe base fading softly to the right. Clean, uncluttered composition, neutral-warm color balance, natural material reflections, no floating elements, no dust or extra props.
```

- **关键控制点**：用 `medium distance` + `straight vertical lines` 防止瓶身透视歪斜；用 `f/8 feel` 保住前后焦平面；用左侧柔光箱 + 右侧负补光（`black negative fill`）同时解决玻璃勾边和黑陶显质感。
- **出片微调方向**：如果黑陶显得发灰，把柔光箱角度调偏侧后方，或补一句 `deep charcoal-black ceramic shadows`；如果玻璃太透看不清轮廓，严格产品保真时不可靠加磨砂改变透明材质，应加强两侧黑旗负补光（`black negative fill`）、背景明暗渐变和边缘高光立住轮廓（仅概念探索允许改材质时才调 `frosted`）。

### 示范二：纪实人像（老修表匠在自然窗光下工作）

**设定目标**：人物特写报道配图，保留真实皮肤、手部岁月感与环境氛围，拒绝影楼磨皮感。

```text
Candid documentary portrait of a 68-year-old watchmaker seated at a worn oak workbench inside a quiet repair shop. He leans forward slightly, wearing a dark navy cotton work apron over a faded chambray shirt, brass loupe resting on his forehead, weathered calloused fingers holding fine steel tweezers over an open mechanical wristwatch movement. Shot at eye level from a comfortable medium-close distance, 50mm documentary lens look, moderate depth of field (f/4 feel) with his head leaned close over the bench so his eyes, hands, and the watch gears lie near the same focal plane and stay sharp while the shelves of tiny glass jars and hanging wall clocks behind him melt into soft bokeh. Illuminated solely by natural overcast daylight from a single tall north-facing window slightly above eye level to camera-left, with his face angled toward the window to cast soft Rembrandt lighting with a gentle triangle of light on his shadow-side cheek and raking light across the woven cotton apron and scratched wood bench. Natural skin texture with visible pores, deep laugh lines, and silver stubble, warm-neutral color grading with subtle 35mm film grain, no airbrushed smoothing, no studio flash.
```

- **关键控制点**：`comfortable medium-close distance` + `50mm` 避免近距畸变又保留现场代入感；中等景深（`f/4 feel`）配合人物前倾使眼、手、机芯靠近同一焦平面；高窗位配合脸部朝向形成伦勃朗光，同时用掠射光带出粗布围裙和旧木桌划痕；明确写出毛孔、胡茬和粗糙手指，压制模型自动磨皮倾向。
- **出片微调方向**：如果暗面太黑看不清面部结构，加一句 `gentle ambient bounce from the pale plaster wall on the right`；如果背景太抢戏，把工作台后的陈设简化为 `dim, uncluttered shop wall in soft out-of-focus shadow`。

### 示范三：食物摄影（刚出炉的酸种面包与半融黄油）

**设定目标**：餐饮海报/菜单主图，强调刚出炉的温度、酥脆外皮与湿润切面，避免冷色调发灰。

```text
Appetizing editorial food photograph of two thick slices of freshly baked country sourdough bread resting on a matte charcoal stoneware plate, one slice topped with a pat of salted butter half-melted into the open airy crumb and a light scatter of flaky sea salt. Set on a weathered dark walnut table with a crumpled oatmeal linen napkin and a vintage matte steel butter knife placed casually to the lower-left. Shot from a 45-degree three-quarter angle at close-medium range, 85mm lens look, shallow depth of field focusing sharply on the glistening melted butter and blistered golden-brown crust while the napkin and far edge of the plate fall into soft blur. Lit by warm directional morning window light from upper-left with a subtle white bounce card on the right to keep the deep crust crevices legible, catching tiny bright specular highlights on the melted butter and sea salt crystals, with faint translucent wisps of steam rising from the warm crumb. Rich warm-neutral color palette, appetizing natural food tones with no blue cast on the bread, crisp flour dusting on the crust, freshly served look.
```

- **关键控制点**：45°斜俯拍同时展示面包表皮和气孔切面；用 `warm directional morning window light` 配合右侧白卡，既保住深色焦壳的细节，又在融化黄油和海盐颗粒上打出晶莹高光；明确写出 `no blue cast on the bread` 防止暗调环境污染食物色温。
- **出片微调方向**：如果蒸汽画得太浓像干冰烟雾，改写为 `barely visible, delicate wisp of steam` 或直接去掉蒸汽、改用融化黄油表达温度；如果面包切面太干，加强 `moist glossy butter pooling inside the crumb pockets`。
