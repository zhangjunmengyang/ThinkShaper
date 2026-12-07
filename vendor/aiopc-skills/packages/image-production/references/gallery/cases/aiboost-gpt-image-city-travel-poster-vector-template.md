# 苏黎世矢量旅行海报模板

[返回总目录](../index.md) · [按用途找图](../categories/poster-01.md)

案例 ID：`aiboost-gpt-image-city-travel-poster-vector-template`。来源标注：GPT Image 2.5。

来源标签与提示词关键词：travel-poster、vector、template、json-prompt、city、水彩、摄影、胶片复古、排版文字、三维。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/gpt-image-city-travel-poster-vector-template.jpg)

## 原始提示词

```text
{
"input": {
"city_name": "{{CITY NAME}}"
},

"generation": {
"type": "premium_illustrated_travel_poster",
"aspect_ratio": "3:4",
"orientation": "portrait",
"resolution": "high",
"reference_mode": "use_uploaded_images_for_style_reference_only",
"city_adaptation": "fully_automatic"
},

"creative_direction": {
"objective": "Create a beautifully composed, destination-specific illustrated travel poster that resembles a premium vintage European travel print with crisp modern vector artwork. Every generated image must feel like an authentic visual postcard of the specified city.",

"art_style": {
  "primary": "refined_flat_vector_illustration",
  "secondary": "mid_century_travel_poster",
  "influences": [
    "classic European tourism posters",
    "Japanese illustrated travel prints",
    "modern editorial vector artwork",
    "minimalist architectural illustration"
  ],
  "rendering": "clean geometric shapes, precise architectural outlines, layered silhouettes, controlled shading, subtle tonal gradients, carefully simplified details",
  "texture": "smooth matte printed-paper appearance with extremely subtle print texture",
  "realism_level": "stylized illustration with recognizable architectural accuracy",
  "avoid": [
    "photorealism",
    "3D rendering",
    "watercolor effects",
    "rough sketching",
    "childish cartoon styling",
    "excessive gradients",
    "plastic-looking surfaces",
    "generic AI artwork"
  ]
},

"destination_intelligence": {
  "instruction": "Identify the actual city, its country, and its most recognizable visual landmarks. Build the composition around a carefully selected combination of authentic architecture, local scenery, transportation, public spaces, and cultural elements.",
  "landmarks": "Select 2 to 4 recognizable landmarks or architectural features associated with the specified city.",
  "architecture": "Reproduce the city's characteristic architectural styles, rooflines, facades, towers, monuments, and urban structures.",
  "natural_environment": "Include locally appropriate mountains, rivers, lakes, coastlines, gardens, trees, or other landscape elements when relevant.",
  "transportation": "Add a locally recognizable train, tram, bus, boat, bicycle, or other transportation element only when appropriate.",
  "cultural_details": "Include subtle, authentic local details such as street lamps, traditional storefronts, bridges, signage, or regional vegetation.",
  "accuracy_rule": "Do not invent landmarks or combine unrelated cities. All recognizable locations and cultural details must correspond to the requested destination.",
  "fallback": "If a city has limited internationally recognizable landmarks, create an authentic composition using its actual architecture, urban character, and regional landscape."
},

"composition": {
  "layout": "large illustrated cityscape in the upper portion, destination typography in a separate lower section",
  "main_illustration": {
    "coverage": "approximately 78 to 83 percent of the canvas height",
    "framing": "a carefully composed, almost rectangular scenic illustration with clean edges",
    "perspective": "slightly elevated or street-level architectural perspective chosen to best showcase the destination",
    "depth_layers": [
      "foreground with flowers, trees, benches, railings, steps, pedestrians, or waterfront details",
      "middle ground with streets, bridges, public spaces, transport, and prominent architecture",
      "background with the city's skyline, secondary landmarks, and natural landscape"
    ],
    "visual_hierarchy": "one dominant landmark supported by complementary architectural elements",
    "spacing": "balanced, intentional, and visually rich without overcrowding",
    "human_figures": "small, elegantly simplified pedestrians used sparingly to establish scale",
    "sky": "clean pale sky with a few minimal stylized clouds or birds when appropriate"
  },

  "foreground_details": {
    "instruction": "Select destination-appropriate details that frame the scene naturally without obscuring its important landmarks.",
    "density": "moderate",
    "rule": "Avoid forcing flowers, boats, trees, or other elements into cities where they would look geographically or compositionally unnatural."
  },

  "background": {
    "color": "warm white or very pale ivory",
    "style": "minimal, uncluttered, print-ready",
    "negative_space": "generous space surrounding the illustration and destination typography"
  }
},

"color_palette": {
  "primary": [
    "deep navy blue",
    "cobalt blue",
    "sky blue",
    "warm ivory",
    "soft cream"
  ],
  "secondary": [
    "muted forest green",
    "sage green",
    "warm architectural beige",
    "terracotta",
    "soft grey"
  ],
  "adaptation": "Adjust accent colors to complement the city's architecture, national character, and natural surroundings.",
  "contrast": "clear and harmonious with strong separation between architectural layers",
  "saturation": "moderate, elegant, and print-friendly",
  "lighting": "bright, soft daylight with minimal hard shadows"
},

"typography": {
  "placement": "centered beneath the illustration",
  "city_name": {
    "text": "{{CITY NAME IN UPPERCASE}}",
    "font_style": "large, elegant, geometric sans-serif",
    "weight": "regular to medium",
    "letter_spacing": "very wide",
    "alignment": "center",
    "color": "deep navy blue",
    "importance": "primary visual anchor of the lower section"
  },

  "country_name": {
    "text": "Automatically identify the correct country and display its name in uppercase",
    "font_style": "small, clean sans-serif",
    "letter_spacing": "wide",
    "alignment": "center",
    "color": "muted navy or a restrained destination-appropriate accent",
    "position": "directly below the city name"
  },

  "decorative_elements": {
    "horizontal_lines": "thin symmetrical horizontal lines on either side of the country name when visually appropriate",
    "national_emblem": "Optional small, accurate national symbol beneath the typography only when suitable",
    "rule": "Keep typography minimal, legible, accurately spelled, and free of additional promotional copy."
  }
},

"image_quality": {
  "edges": "crisp and clean",
  "architecture": "recognizable, coherent, and carefully detailed",
  "shapes": "precise geometric silhouettes",
  "print_quality": "premium travel-poster finish",
  "composition_quality": "professional graphic-design balance",
  "text_quality": "correct city and country spelling",
  "final_appearance": "a sophisticated collectible illustrated travel poster suitable for high-quality social media publishing"
}

},

"strict_rules": {
"preserve_reference_style": true,
"change_destination_automatically": true,
"use_real_city_landmarks": true,
"use_correct_country_name": true,
"keep_illustration_above_typography": true,
"maintain_clean_ivory_background": true,
"maintain_wide_letter_spacing": true,
"keep_composition_balanced": true,
"no_unrequested_text": true,
"no_watermarks": true,
"no_borders_unless_integral_to_design": true,
"no_photographic_rendering": true,
"no_unrelated_landmarks": true,
"no_misspelled_text": true
},

"negative_prompt": [
"photorealistic photography",
"3D CGI",
"anime",
"childlike cartoon",
"watercolor painting",
"oil painting",
"messy sketch lines",
"overly textured paper",
"dark dramatic lighting",
"neon colors",
"cluttered composition",
"distorted buildings",
"incorrect landmarks",
"geographically inconsistent scenery",
"unreadable typography",
"misspelled city name",
"incorrect country name",
"random letters",
"excessive text",
"watermarks",
"logos",
"cropped landmarks",
"unbalanced typography",
"photographic cutouts"
]
}
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-poster-2.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@Maercihh on X](https://x.com/Maercihh/status/2113234692199641441)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
