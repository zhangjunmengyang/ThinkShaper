# 从案例改写到制作

以下是未实测的改写练习。需要成图或成片时，继续执行对应制作章节中的工具调用与验收。

以下练习用于把本章方法落到实际制作前的准备工作，非真实执行记录：

### 练习 1：运动水壶低机位跟拍短片
1. **制作方法**：读 [对应制作章节](../references/generation.md)，用下列案例改写当前任务。
2. **选案例**：调出 [aiboost-kling-paper-bag-locked-tracking](../references/gallery/cases/aiboost-kling-paper-bag-locked-tracking.md) 与 [aiboost-kling-eagle-pov-steppe-flight](../references/gallery/cases/aiboost-kling-eagle-pov-steppe-flight.md) 原文。
3. **拆变量**：保留「刚性锁定 + 居中稳定 + 背景视差 + 物理速度反馈」，把牛皮纸袋换为哑光运动水壶，街道换为清晨林荫跑道。
4. **改写**：写 6–8 秒单镜提示词，明确水壶居中偏下、指节发力、水壶内液体随步伐晃动、跑道标线与树影高速后掠、禁手持抖动。
5. **验收**：实际出片播放后核对三项——水壶是否稳定不漂移、背景视差是否连贯、是否出现多余切镜或畸变手指。

### 练习 2：产品参数卡锁定机位动效与音效
1. **制作方法**：读 [对应制作章节](../references/programmatic-video.md)，用下列案例改写当前任务。
2. **选案例**：调出 [aiboost-h3-anime-football-player-stats-ui-animation](../references/gallery/cases/aiboost-h3-anime-football-player-stats-ui-animation.md) 原文。
3. **拆变量**：保留「参考图唯一视觉权威 + 固定正视机位 + 分秒数据揭示 + 无音乐/无对白分轨音效」，把动漫球员卡换为耳机或户外电源参数卡。
4. **实现**：按 0–2s 扫描揭示、2–6s 数值与进度条锁定、6–8s 稳态保持编排程序时间线；文字和目标数值直接绑定原始数据，音轨另行放置启动嗡鸣、滴答与确认音。纯生成版本只用于视觉探索。
5. **验收**：出片后逐帧核对文字与数字是否与原参考图一致、是否发生未经请求的透视倾斜、确认音是否贴合进度条落点。

### 练习 3：雨夜书店双人英语对白与微动作停顿
1. **制作方法**：读 [对应制作章节](../references/sound-and-captions.md)，用下列案例改写当前任务。
2. **选案例**：调出 [aiboost-kling-indian-accent-order](../references/gallery/cases/aiboost-kling-indian-accent-order.md) 与 [aiboost-kling-japanese-station-bento](../references/gallery/cases/aiboost-kling-japanese-station-bento.md) 原文。
3. **拆变量**：保留「口音前置声明 + 极简说话人 + 动作切分停顿」，把西餐厅点餐换为雨夜书店收银台借伞对话。
4. **改写**：写 6–8 秒单镜，店员轻声用带苏格兰口音的英语说第一句，随后低头递出透明雨伞（动作停顿）再说第二句；顾客接伞回一句短答。
5. **验收**：出片播放后核对口音是否在前句即生效、递伞动作是否自然隔开两句话、口型与收音是否同步无抢话。

案例中的 @Image、@Video 和秒数是来源的表达方式，使用时换成当前工具支持的实际附件与时长；不能直接当作有效 API 参数。焦段数字表示预期视野与景别，透视还取决于机位距离。严格保持 UI 文字、数字与形状的动效优先用 [程序化视频](../references/programmatic-video.md)；把生成式版本作为风格探索，不靠一句“只做动效”保证保真。
