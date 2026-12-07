# 上方蓝图与下方现代住宅渲染对照图

[返回总目录](../index.md) · [按用途找图](../categories/architecture-01.md)

案例 ID：`aiboost-nano-banana-blueprint-to-render-modern-house-split-2`。来源标注：Nano Banana 2。

来源标签与提示词关键词：blueprint、architecture、split-layout、json-prompt、house、摄影。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/nano-banana-blueprint-to-render-modern-house-split-2.jpg)

## 原始提示词

```text
{
  "objective": "Create a 3:4 split architectural visualization where the top half is a precise top-down blueprint and the bottom half is a photorealistic modern house that matches the blueprint EXACTLY, with strict enforcement that the house is single-story and ALL enclosed rooms are fully covered by a roof",

  "aspect_ratio": "3:4",

  "composition": {
    "layout": "exact vertical 50/50 split",
    "top_half": "blueprint",
    "bottom_half": "photorealistic house render",
    "alignment": "perfect one-to-one correspondence between blueprint and built house"
  },

  "top_section": {
    "type": "architectural blueprint",
    "view": "true top-down orthographic",
    "style": "dark luxury blueprint",
    "visual_style": {
      "background": "deep navy / charcoal",
      "lines": "thin glowing beige / gold lines",
      "walls": "clean, precise, slightly extruded",
      "labels": "minimal sans-serif",
      "lighting": "soft ambient glow"
    },
    "content_requirements": [
      "exact outer footprint",
      "garage placement on the left",
      "front porch centered",
      "central living room",
      "kitchen & dining at rear center",
      "master bedroom on right side",
      "secondary bedrooms in correct positions",
      "bathrooms placed accurately",
      "backyard pool and deck",
      "all doors and windows clearly mapped"
    ],
    "rule": "blueprint is the absolute source of truth for the render below"
  },

  "bottom_section": {
    "type": "photorealistic architectural render",
    "constraint": "MUST MATCH BLUEPRINT EXACTLY — ZERO DEVIATION",

    "architecture": {
      "style": "modern luxury house",
      "floors": "single-story ONLY (no second level, no rooftop living space)",
      "form_language": [
        "clean rectangular volumes",
        "flat roof slabs",
        "minimalist geometry"
      ],
      "materials": [
        "smooth concrete",
        "light stone",
        "wood accents",
        "glass panels",
        "dark metal frames"
      ]
    },

    "camera": {
      "angle": "front-facing elevated view",
      "description": "slightly above eye level to clearly show facade AND full roof layout",
      "lens": "28mm–35mm"
    },

    "environment": {
      "setting": "clean suburban plot",
      "elements": [
        "driveway",
        "lawn",
        "minimal landscaping",
        "backyard pool visible"
      ]
    },

    "lighting": {
      "time": "golden hour",
      "style": "soft natural light"
    }
  },

  "exact_match_protocol": {
    "priority": "absolute",
    "rules": [
      "footprint must match EXACTLY",
      "room positions must match EXACTLY",
      "garage must match EXACTLY",
      "pool and deck must match EXACTLY",
      "no added or missing structures",
      "no shifting of walls or volumes"
    ]
  },

  "roof_rules": {
    "priority": "critical",
    "requirements": [
      "ALL enclosed rooms MUST have roof coverage",
      "NO room can be left exposed",
      "roof outline must match footprint EXACTLY",
      "roof slabs must align with each room mass",
      "no floating or disconnected roof elements",
      "porch, deck, and pool remain uncovered ONLY if defined as open areas",
      "NO second floor structures",
      "NO rooftop terraces or extra levels"
    ]
  },

  "style": {
    "top": "dark premium blueprint",
    "bottom": "photorealistic modern house",
    "overall": "clean, high-end architectural presentation"
  },

  "negative_constraints": [
    "no missing roofs",
    "no second floor",
    "no rooftop additions",
    "no mismatch between blueprint and render",
    "no extra rooms",
    "no distorted proportions",
    "no clutter"
  ]
}
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-architecture.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@craftian_keskin on X](https://x.com/craftian_keskin/status/2052115300724711764)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
