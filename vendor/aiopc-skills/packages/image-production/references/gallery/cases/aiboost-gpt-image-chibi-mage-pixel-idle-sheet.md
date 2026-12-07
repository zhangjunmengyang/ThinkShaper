# Q版法师 16 帧像素待机精灵图

[返回总目录](../index.md) · [按用途找图](../categories/character-01.md)

案例 ID：`aiboost-gpt-image-chibi-mage-pixel-idle-sheet`。来源标注：GPT Image 2.5。

来源标签与提示词关键词：pixel-art、sprite-sheet、idle-animation、game-art、像素。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/gpt-image-chibi-mage-pixel-idle-sheet.jpg)

## 原始提示词

```text
Turn the character in my uploaded reference image into an adorable pixel-art sprite with a looping idle animation.

CHARACTER
Use the uploaded image as the character reference. Preserve the character’s recognizable features, colors, hairstyle, outfit, accessories, and distinctive silhouette. Adapt its original anatomy into cute chibi proportions without forcing non-human characters into a human body. If the reference is cropped, infer the missing body details to match the visible design.

STYLE
Create crisp pixel art with clearly defined square pixels, clean outlines, and a cohesive limited palette. No blurry edges, smooth vector styling, or realistic rendering.

ANIMATION
Create 16 consecutive frames of one subtle, seamless idle animation:
- Gentle breathing with a tiny rise and fall of the upper body.
- Slight secondary movement in hair, clothing, or relevant appendages.
- One brief natural blink if the character has visible eyes.
- Keep the character in place, with its feet or contact points anchored.
- Keep the design, proportions, camera angle, and scale consistent.
- No walking, turning, dramatic gestures, or scene changes.
- Make the last frame transition smoothly back to the first.

SPRITE SHEET
Arrange the 16 frames in exactly 4 columns × 4 rows, ordered left to right, top to bottom.
Canvas: 1024 × 1024 pixels.
Each cell: 256 × 256 pixels.
Use identical alignment and a fixed baseline across all cells.
Keep the entire character inside each cell, with at least 16 pixels of transparent padding on every side, including around moving accessories.
No overlapping cells, grid lines, labels, text, or watermarks.

TRANSPARENCY
Use a genuinely transparent RGBA background with alpha zero outside the character.
Do not draw a checkerboard or add a solid background, floor, or cast shadow.
Preserve white and pale details inside the character.

DELIVERABLES
Complete the actual files, not just instructions:
1. A transparent 4 × 4 PNG sprite sheet.
2. A transparent animated GIF of the single character, using all 16 frames at 256 × 256 pixels, looping forever with an approximately 2.4-second cycle.
3. A ZIP containing all 16 individual transparent PNG frames.

Use available image-generation and file-processing tools to generate the artwork, split the sheet, and assemble the GIF. Use nearest-neighbor sampling if resizing is needed to preserve crisp pixels.

Before exporting, inspect all 16 frames. Remove stray pixels and any fragments from neighboring cells, especially above the head or below the feet. Check for clipping, unwanted position jumps, background artifacts, and GIF trails. Ensure the final PNG and GIF backgrounds are truly transparent.
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-character.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@Mayz1169 on X](https://x.com/Mayz1169/status/2097533706022056339)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
