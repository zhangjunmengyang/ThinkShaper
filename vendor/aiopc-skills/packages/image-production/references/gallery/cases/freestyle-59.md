# 主题海报版式设计

[返回总目录](../index.md) · [按用途找图](../categories/document-01.md)

案例 ID：`freestyle-59`。来源标注：GPT Image（来源标注）。

来源标签与提示词关键词：UI、Poster、Character、Tech、Travel、Story、排版文字、三维。

## 样图

![来源样图 1](https://raw.githubusercontent.com/freestylefly/awesome-gpt-image-2/af24cae98d95cc308260b1d637fb1227f9a6e5ca/data/images/case59.jpg)

## 原始提示词

```text
{
  "type": "cinematic promotional poster",
  "style": "3D CGI animation style, highly detailed, dramatic lighting, caricature characters",
  "characters": [
    { "id": "char1", "description": "large shirtless man with long black hair, beard, and glasses" },
    { "id": "char2", "description": "elderly woman in a kimono with white hair tied up" },
    { "id": "char3", "description": "small man with a topknot, glasses, mustache, wearing a bright green sweater" }
  ],
  "layout": {
    "panels": [
      {
        "position": "top",
        "scene": "wide shot of a town street with buildings and a city skyline in the background",
        "characters_present": ["char1", "char2", "char3"],
        "text_overlays": [
          "{argument name=\"intro text\" default=\"ある日ーー\"}",
          "いつもの日常がーー",
          "こんばんは"
        ]
      },
      {
        "position": "middle left",
        "scene": "close-up of char1 looking shocked against a dark fiery background",
        "text_overlays": [
          "{argument name=\"shocked text\" default=\"私が出禁？\"}"
        ]
      },
      {
        "position": "middle right",
        "scene": "close-up of char2 looking angry and pointing against a stormy sea background",
        "text_overlays": [
          "{argument name=\"angry text\" default=\"海を荒らすな！\"}"
        ]
      },
      {
        "position": "bottom",
        "scene": "char3 pointing, char1 screaming, a second instance of char3 falling backwards, and char2 sitting angrily against a fiery chaotic background",
        "text_overlays": [
          "全然出ない！"
        ],
        "bottom_titles": [
          "{argument name=\"main title\" default=\"パチンコ軍団親のイメチェン\"}",
          "{argument name=\"subtitle\" default=\"LINEスタンプ販売中\"}"
        ]
      }
    ]
  }
}
```

## 来源与署名

- [freestylefly/awesome-gpt-image-2](https://github.com/freestylefly/awesome-gpt-image-2/blob/af24cae98d95cc308260b1d637fb1227f9a6e5ca/data/cases.json)；MIT（[许可文本](../../../LICENSE.gallery.freestylefly.txt)）。
  - [仓库案例页](https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/gallery-part-1.md#case-59)。
  - [@X64zzotSKCGtYmt](https://x.com/X64zzotSKCGtYmt)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
