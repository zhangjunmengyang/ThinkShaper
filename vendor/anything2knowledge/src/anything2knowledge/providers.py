"""OpenAI-compatible ASR and multimodal endpoints, including Sushi's video frames."""

import base64
import json
from io import BytesIO
from PIL import Image
import math
import os
import urllib.error
import urllib.request
import uuid


def post(url, data, content_type, key, timeout):
    headers = {"Content-Type": content_type}
    if key:
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(url, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        msg = e.read(800).decode(errors="replace")
        raise ValueError(f"Provider HTTP {e.code}: {msg}") from e


def transcribe(base, model, wav, timeout):
    boundary = uuid.uuid4().hex
    parts = []
    for k, v in [("model", model), ("response_format", "verbose_json")]:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
        )
    parts.extend(
        [
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode(),
            wav.read_bytes(),
            f"\r\n--{boundary}--\r\n".encode(),
        ]
    )
    return post(
        base.rstrip("/") + "/audio/transcriptions",
        b"".join(parts),
        "multipart/form-data; boundary=" + boundary,
        os.getenv("A2K_ASR_KEY"),
        timeout,
    )


def rows(value, duration):
    if not isinstance(value, list):
        raise ValueError("Expected an array of timestamped segments")
    out = []
    for item in value:
        a, b = float(item["start"]), float(item["end"])
        text = item["text"]
        if not (
            math.isfinite(a) and math.isfinite(b) and 0 <= a < b <= duration + 0.25
        ):
            raise ValueError(f"Invalid segment time {a}..{b} for duration {duration}")
        if not isinstance(text, str):
            raise ValueError("ASR text must be a string")
        if text.strip() and a < duration:
            row = {"start": a, "end": min(b, duration), "text": text.strip()}
            if item.get("timing") in ("chunk", "segment", "imported"):
                row["timing"] = item["timing"]
            out.append(row)
    return sorted(out, key=lambda v: (v["start"], v["end"]))


def jpeg_url(path, *, video=False):
    data = path.read_bytes()
    if video:
        with Image.open(BytesIO(data)) as image:
            if image.width > 768 or image.height > 512:
                image.thumbnail((768, 512), Image.Resampling.LANCZOS)
                buf = BytesIO()
                image.save(buf, format="JPEG", quality=85)
                data = buf.getvalue()
    return "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")


def watch(base, model, paths, fps, prompt, timeout):
    content = [
        {"type": "text", "text": prompt},
        {
            "type": "video_url",
            "video_url": {
                "fps": fps,
                "frames": [jpeg_url(p, video=True) for p in paths],
            },
        },
    ]
    return complete(base, model, content, timeout, sushi=True)


def ask(base, model, mode, frames, prompt, timeout):
    content = [{"type": "text", "text": prompt}]
    for f in frames:
        content.append(
            {"type": "text", "text": f"Frame {f['id']}, source time {f['time']:.2f}s"}
        )
        content.append({"type": "image_url", "image_url": {"url": jpeg_url(f["path"])}})
    return complete(base, model, content, timeout, sushi=(mode == "sushi"))


def complete(base, model, content, timeout, sushi, *, max_tokens=1800):
    payload = {
        "model": model,
        "temperature": 0,
        "max_tokens": max_tokens,
        "messages": [{"role": "user", "content": content}],
    }
    if sushi:
        payload["reasoning_effort"] = "off"
        payload["response_format"] = {"type": "json_object"}
    result = post(
        base.rstrip("/") + "/chat/completions",
        json.dumps(payload).encode(),
        "application/json",
        os.getenv("A2K_VISION_KEY"),
        timeout,
    )
    answer = result["choices"][0]["message"]["content"]
    if not isinstance(answer, str):
        raise ValueError("Expected a JSON text response from vision model")
    answer = answer.strip()
    if answer.startswith("```") and answer.endswith("```"):
        answer = answer.split("\n", 1)[-1][:-3].strip()
    return json.loads(answer)
