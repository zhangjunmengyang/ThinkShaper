# 炭治郎十六帧像素精灵图与水之呼吸攻击

[返回总目录](../index.md) · [按用途找图](../categories/character-01.md)

案例 ID：`aiboost-gpt-image-tanjiro-pixel-sprite-sheet-water-attack`。来源标注：GPT Image 2.5。

来源标签与提示词关键词：pixel-art、sprite-sheet、animation、anime、像素、角色一致性。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/gpt-image-tanjiro-pixel-sprite-sheet-water-attack.jpg)

## 原始提示词

```text
Using the character reference image I upload, create a pixel-art battle animation. Deliver a transparent animated GIF and a 4×4 sprite sheet containing 16 sequential frames.

CHARACTER FIDELITY
Identify the character’s hairstyle, outfit, colors, weapon, proportions, and distinctive features. Translate them into a recognizable chibi pixel-art sprite. Keep the character’s identity, scale, clothing, and equipment consistent across all frames.

BATTLE DESIGN
Automatically design an attack that suits the character:
- If they carry a weapon, build the animation around it.
- If their abilities are clearly identifiable, use the appropriate effects, such as water, fire, or lightning.
- If their abilities are unclear, create a plausible physical attack based on their appearance. Do not invent unrelated powers.

Proceed without asking preliminary questions. Create one coherent battle loop:
Ready stance → Anticipation → Attack → Impact peak → Effects dissipate → Recovery.

Distribute the sequence naturally across 16 frames. The final frame must transition smoothly into the first. Animate actual changes in pose and body mechanics; do not fake movement by merely translating or rotating a static character image.

PIXEL-ART STYLE
Use crisp 16-bit game-style pixel art with readable silhouettes, sharp pixel edges, and a restrained palette. Maintain a consistent pixel scale for both the character and effects. Avoid blur, photorealistic rendering, and style drift.

SPRITE SHEET REQUIREMENTS
- Exactly 4 columns × 4 rows, totaling 16 frames.
- Frames play left to right, then top to bottom.
- All cells must have identical dimensions.
- Use a fixed camera, consistent character scale, a stable ground baseline, and consistent animation registration.
- Each cell contains exactly one character.
- Keep the entire body, weapon, and effects inside its cell.
- Leave sufficient transparent padding on every side. Nothing may cross cell boundaries or be cropped.
- No text, frame numbers, grid lines, watermarks, or background scenery.

TRANSPARENCY AND ANIMATION
Generate a genuinely transparent RGBA PNG. Do not draw a checkerboard pattern to imitate transparency.

Slice the sheet into frames and assemble a transparent, infinitely looping GIF. Adjust frame durations to emphasize anticipation and fast strikes. Aim for a total loop duration of approximately 1.5–2 seconds.

Preserve full alpha transparency in the PNG files. Use a transparent palette index and correct frame disposal in the GIF to prevent trails from previous frames.

DELIVERABLES AND QUALITY CHECK
Create the actual files, not just prompts or instructions:
1. A transparent 4×4 PNG sprite sheet.
2. A playable transparent battle GIF.
3. A ZIP containing all 16 individual transparent PNG frames.

Before delivery, verify that there are exactly 16 frames, transparency is genuine, the character remains consistent, no neighboring frames bleed into the crops, the action plays in the correct order, and the loop has no obvious positional jumps. Fix any issues before presenting the GIF preview and download links.
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-character.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@Mayz1169 on X](https://x.com/Mayz1169/status/2097539942985728162)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
