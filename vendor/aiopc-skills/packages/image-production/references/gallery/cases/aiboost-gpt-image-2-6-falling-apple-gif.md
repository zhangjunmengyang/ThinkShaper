# 红色苹果挂在树枝上

[返回总目录](../index.md) · [按用途找图](../categories/portrait-01.md)

案例 ID：`aiboost-gpt-image-2-6-falling-apple-gif`。来源标注：GPT Image 2.6。

来源标签与提示词关键词：gif、animation、nature、frame-settings、摄影。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/gpt-image-2-6-falling-apple-gif.jpg)

## 原始提示词

```text
ChatGPT Images 2.6 が登場しました🩵

大きな変更点としてはGIF機能の登場です！🎉

とはいえ、

😺「どうやって使ったらいいの？」

という感じだと思うので簡単に検証してみました。(Proプラン/ Instant)

まず公式ドキュメントにはこんなことが書いてありました↓

https://
developers.openai.com/api/docs/guide
s/image-prompting?model=gpt-image-2.6&utm_source=chatgpt.com
…

つまりGIFに関して設定できることは
・サイズ
・フレーム数(枚数): 2~64フレーム
・表示間隔: 20-2000ms / 10ms刻み
のようです。

画像①〉ですから、以下のプロンプトで試してみました。
『

3:4.
GIF生成
frame_count = 64
frame_duration_ms = 30
3:4で木からりんごが落ちる差分

　　　　　　　　　　　　　　　　　』

【結果】解像度は荒いものの滑らかに描写された。

画像②〉次に、枚数を減らして表示間隔を伸ばしてみました。
frame_count = 32
frame_duration_ms = 60

【結果】解像度が少し良くなり、なめらかさは普通。

画像③〉最後に枚数を少なく、間隔を長くしました。
frame_count = 8
frame_duration_ms = 120

【結果】 解像度は一番良いが、なめらかさはカクカク。

《結局なに？》
ここからわかることは、生成枚数と解像度はトレードオフだということです。

理由は(画像④)のように、生成時にChatGPTは一枚の画像に複数枚の画像をグリッド生成し、その中から切り取って並べるようにGIFを生成していると思われるためです。

おそらく、画像の一貫性を保つための仕様だと思われます。
(複数枚を別々に生成するより、一枚の中でグリッドした方が同じ顔やものが生成されやすい)

つまりフレーム枚数が増えれば増えるほど、一枚の画像の中のグリッドされた区画は小さくなりますから、解像度が低くなるということに注意すべきということです。

《わたしのおもったこと》
まだ検証が浅いのであくまで私の意見となりますが、GIF生成する時は
「フレーム数と解像度のトレードオフ」
に注意しながら
frame_count =
frame_duration_ms =
を設定するといいのではないかということです。

※ちなみに画像④は9枚にした方が余白ができず、よかったみたいですね。
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-realism.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@rei_aitech on X](https://x.com/rei_aitech/status/2118245102409908571)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
