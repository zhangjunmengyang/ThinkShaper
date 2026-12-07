---
name: video-production
description: 规划、制作、剪辑、配音字幕、程序化渲染与导出验收视频内容时使用（包括按内置运镜与转场案例改写提示词、双栏脚本与分镜、产品录屏、AI 视频生成与任务查询下载、时间线剪辑与变速重映射、字幕与章节条、成片质检）。不用于仅提及视频的日常问答、社媒账号运营与发布流程，或纯图文/静态图制作。
---

# 视频制作

面向单镜头生成、产品录屏、多段剪辑与程序化渲染的独立执行入口。简单任务直接做，不强制走完整项目流程或填满表格；制作与对外发布分开。

**工具归属**：Rightoo 的 MaaS 工具 `create_video`、`get_video`、`wait_video`、`download_video`、`list_videos` 统一由本技能承接，调用与恢复约定见[视频工具接入](references/tools.md)。图片素材复用图片制作能力；成片的账号选择、发布与数据复盘交内容运营。

## 能力边界与交付底线

- **区分已接能力与本机工具**：当前 MaaS 的 `wan3.0-video` 入口提供**异步文生视频**，尚未接入首帧、图生视频、时长或音频选项；不自带本地录屏、时间线剪辑、精准抠图或所有第三方视频模式（如动作迁移、局部重绘）。
- **缺工具时的诚实交付**：涉及录屏、剪辑拼接、转写、程序化渲染或完整解码核验时，先确认本机是否具备对应工具（详见 [视频工具接入](references/tools.md)）。缺少工具时直接说明缺口，交付可落地的上游稿件（双栏脚本、镜头清单、时间映射表或首帧与镜头简报），不把提示词当成媒体成品。
- **事实与核验底线**：保持产品标签、界面文字、数据与授权来源真实；未实际观看画面、试听音轨或完整解码核验前，不宣称成片已通过检查。

## 简单任务直接执行

- **单段 AI 视频生成**：真实产品操作与真人口播优先实拍或录屏；空镜、概念示意或短切镜再用生成，单镜头只安排一个主运动节拍。需要稳定人物或产品外观时应选支持参考图的后端；当前 MaaS 文生视频入口不能接收首帧。调用 `create_video` 时同一次请求重试保持同一 `request_id`，超时或状态不明时先查原任务再决定是否恢复，不重复提交；成片下载后给出当前宿主可打开的实际路径或原生附件。
- **快速脚本与镜头清单**：按信息因果顺序与理解负担起稿，至少用“声音/旁白 | 画面/动作”双栏让画文互补；允许有理由的片头、静止镜头或非口播结构，通过实际口读或试看估算节奏，确保屏显文字留足阅读时间。
- **基础导出与验收**：容器、编码、帧率与音画时长按目标平台、下游剪辑或交付要求确定，不默认强制 MP4、CFR 或音画等长；仅在目标编码或像素格式要求时约束偶数宽高，下游不支持 VFR 或确认时间偏移时再转 CFR。交付前核对流参数与旋转标记，并做完整解码或通篇播放检查，不以静帧抽检替代动态核验。

## 把参考用到本次制作

需要运镜、转场、风格或参考驱动生成时，按下方任务表进入制作章节，读取其中最接近的案例。先提取动作轨迹、镜头运动、切点、声音节拍和跨镜保持项，再替换成当前主体与场景。更多作品按 [用途](references/gallery/index.md) 或 [运镜与风格](references/gallery/styles.md) 逐层查阅。

原始提示词、预览与来源链接保存在本技能中。只读当前用到的案例；需要判断动态效果时观看选中的原片，静态预览不能证明运动、口型或音画同步。来源平台的时长与附件语法要适配当前工具，长分镜按实际能力拆段。

将改写结果用于生成、实拍、录屏或程序动画，再进入剪辑和成片核验。用户要视频时继续制作实际媒体，不停在挑选案例或输出提示词。

## 按任务选择参考路径

按当前请求只读对应章节；具体案例与改写方法已经放在其使用环节。

| 当前任务 | 制作方法 | 可用样例 |
| --- | --- | --- |
| 写脚本、拆镜头、控节奏与连续性 | [脚本与分镜](references/script-and-storyboard.md)：音画分栏、时间码、尺度变化与状态继承 | [纸城市展开](references/gallery/cases/aiboost-seedance-paper-city-first-fold.md)、[动作追逐](references/gallery/categories/action-01.md) |
| 生成单镜、跟拍、参考驱动、群舞与时间特效 | [生成与改视频](references/generation.md)：参考分工、运动规则、失败排查 | [广告](references/gallery/categories/commercial-01.md)、[舞蹈](references/gallery/categories/dance-01.md)、[特效](references/gallery/categories/vfx-01.md) |
| 快切、动作匹配、产品转场与生活流拼接 | [选段与剪辑](references/editing-timeline.md)：硬切与形变的选择、入出点、时间重映射 | [角色蒙太奇](references/gallery/cases/aiboost-h3-character-detail-montage.md)、[护肤品转场](references/gallery/cases/aiboost-seedance-fermina-skincare-splash-commercial.md) |
| 对白、口音、动作停顿、配音与字幕 | [声音与字幕](references/sound-and-captions.md)：说话人与动作对应、分轨混音、字幕时轴 | [对白与口播](references/gallery/categories/dialogue-01.md) |
| 精确 UI、参数卡、图形与数据动效 | [程序化视频](references/programmatic-video.md)：将参考节拍转成确定时间线 | [参数卡原例](references/gallery/cases/aiboost-h3-anime-football-player-stats-ui-animation.md) |
| 产品录屏与实拍准备 | [拍摄与录屏](references/capture.md)：真实操作、机位与动作因果 | 按当前产品和场地准备 |
| 编码导出与成片核验 | [导出与检查](references/export-and-quality.md)：流参数、完整解码与通篇播放 | 按实际成片核验 |
| 工具调用与异步任务恢复 | [视频工具接入](references/tools.md)：去重、查询与下载 | 以当前工具能力为准 |

## 案例与交接模板

- **从原例到当前任务**：[案例改写与制作](examples/case-adaptation.md) 演示锚点跟拍、参数卡动效与对白停顿。
- **混合制作参考**：[产品演示案例](examples/product-demo.md)（原创虚构案例，演示录屏 + 真人口播 + 轻量程序动画在口播换版后的时间重映射、字幕联动与待执行验收清单）。
- **交接与记录模板**：[视频制作交接表](assets/production-sheet.md)（按任务复杂度裁剪填写，记录任务约束、双栏稿、素材参数、时间映射与核验状态）。
