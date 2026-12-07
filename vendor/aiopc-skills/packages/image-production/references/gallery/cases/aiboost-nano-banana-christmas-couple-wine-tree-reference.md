# 圣诞树旁举酒杯的情侣合影

[返回总目录](../index.md) · [按用途找图](../categories/portrait-01.md)

案例 ID：`aiboost-nano-banana-christmas-couple-wine-tree-reference`。来源标注：Nano Banana Pro。

来源标签与提示词关键词：christmas、portrait、couple、photoreal、摄影、角色一致性。

## 样图

![来源样图 1](https://raw.githubusercontent.com/ai-boost/awesome-image-video-prompts/345f6dceab82b25fd3bf02118173cc777d1d459f/previews/nano-banana-christmas-couple-wine-tree-reference.jpg)

## 原始提示词

```text
{
  "generation_request": {
    "meta_data": {
      "tool": "NanoBanana Pro",
      "task_type": "text_to_image_photoreal_couple_christmas_lifestyle",
      "version": "v1.1",
      "priority": "high"
    },
    "references": {
      "reference_images": {
        "person_A_male": "UPLOAD_MALE_REFERENCE_IMAGE (REQUIRED)",
        "person_B_female": "UPLOAD_FEMALE_REFERENCE_IMAGE (REQUIRED)",
        "pose_mood_reference": "UPLOAD_THIS_COUPLE_CHRISTMAS_PHOTO (OPTIONAL)"
      },
      "reference_rules": {
        "preserve_identity_person_A": true,
        "preserve_identity_person_B": true,
        "identity_lock_strength_A": 0.995,
        "identity_lock_strength_B": 0.995,
        "face_similarity_priority": "MAX",
        "preserve_facial_proportions": true,
        "preserve_eye_shape_nose_lips_jawline": true,
        "keep_age_and_gender_consistent": true,
        "no_beautify_no_face_morph": true,
        "do_not_copy_any_unprovided_identity": true
      }
    },
    "output_settings": {
      "aspect_ratio": "3:4",
      "orientation": "portrait",
      "resolution": "ultra_high_res",
      "render_style": "raw_lifestyle_flash_photo",
      "sharpness": "high_subject_soft_background",
      "film_grain": "subtle",
      "color_grade": "warm_cozy"
    },
    "creative_prompt": {
      "scene_summary": "A candid, cozy Christmas living-room photo of a couple sitting closely in front of a decorated Christmas tree. The woman (identity locked to Person B) sits in the foreground, slightly angled toward camera, smiling warmly with glossy red lips, holding a large wine glass with red wine in her right hand. She wears a strapless black textured/feathered mini dress (photoreal fabric), minimal jewelry, and long straight or softly wavy black hair. The man (identity locked to Person A) sits behind her, leaning in from the left, smiling at the camera, wearing a cream/white short-sleeve shirt and light beige pants. His arm wraps around her waist in a natural cuddle pose. The floor is filled with wrapped presents and gift bags in the foreground. The Christmas tree is lush with red ribbon garlands and ornaments. Realistic on-camera flash look, slightly dim room, warm shadows, authentic home vibe.",
      "composition": {
        "framing": "portrait medium shot, couple centered, woman dominant in frame, man behind her slightly left",
        "camera_angle": "slightly above eye level, handheld",
        "depth_of_field": "moderate DOF; faces tack sharp; tree and gifts slightly softer",
        "props": "wine glass in woman’s hand; multiple wrapped gifts in foreground; no extra random objects"
      },
      "environment": {
        "location": "cozy living room at night",
        "tree_decor": "classic warm holiday decor: red ribbons, gold/neutral ornaments, subtle lights",
        "gift_wrap": "assorted gift bags and wrapped boxes with ribbons, realistic paper textures"
      },
      "lighting_and_camera": {
        "capture_style": "real smartphone/compact-camera flash photo",
        "lighting": "single on-camera flash as main light; warm ambient spill from tree lights; natural shadows",
        "realism": "natural skin texture, realistic pores, no over-smoothing",
        "lens_feel": "28–35mm equivalent",
        "noise": "subtle low-light grain (authentic)"
      },
      "strict_rules": [
        "Exactly 2 people only (Person A + Person B)",
        "Both faces must match their respective references exactly (no identity drift)",
        "Keep the same couple pose: man behind hugging, woman in front holding wine glass",
        "Photoreal candid flash look (not studio)",
        "No text, no logos, no watermark"
      ]
    },
    "negative_prompt": [
      "identity drift",
      "different face",
      "face swap artifacts",
      "beautify filter",
      "plastic skin",
      "over-smoothed face",
      "cgi look",
      "anime",
      "cartoon",
      "extra people",
      "extra limbs",
      "deformed hands",
      "extra fingers",
      "blurred faces",
      "text",
      "logo",
      "watermark"
    ]
  }
}
```

## 来源与署名

- [ai-boost/awesome-image-video-prompts](https://github.com/ai-boost/awesome-image-video-prompts/blob/345f6dceab82b25fd3bf02118173cc777d1d459f/pages/zh/image-portrait.md)；GPL-3.0（[许可文本](../../../LICENSE.gallery.ai-boost.txt)）。
  - [@astronomerozge1 on X](https://x.com/astronomerozge1/status/2004920668299682084)。

这里保留来源的模型名称、品牌、文字和参数；用于新任务时按实际素材、事实与当前工具改写。
