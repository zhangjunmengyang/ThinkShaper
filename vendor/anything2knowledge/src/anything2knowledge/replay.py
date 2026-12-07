"""Small, timestamped audio or visual evidence for an agent revisiting a video."""

import json
import math
import os
import shutil

from PIL import Image, ImageDraw, ImageOps

from . import media, temporal


def _times(video, ref):
    source, marker, span = ref.partition("#t=")
    if not marker or source != media.fingerprint(video):
        raise ValueError("The evidence reference must identify this video")
    times = span.split(",")
    if len(times) > 2:
        raise ValueError("Expected a reference with one time or a start,end range")
    return float(times[0]), float(times[1]) if len(times) == 2 else None


def _contact_sheet(folder, frames):
    columns = min(4, len(frames))
    sheet = Image.new("RGB", (320 * columns, 202 * math.ceil(len(frames) / columns)))
    draw = ImageDraw.Draw(sheet)
    for i, frame in enumerate(frames):
        x, y = i % columns * 320, i // columns * 202
        with Image.open(folder / frame["file"]) as image:
            thumb = ImageOps.contain(image, (320, 180))
            sheet.paste(thumb, (x + (320 - thumb.width) // 2, y))
        draw.text((x + 5, y + 181), f"{frame['time']:.3f}s", fill="white")
    sheet.save(folder / "overview.jpg", quality=88)


def read_media(video, out, *, kind, ref=None, start=None, end=None, fps=4):
    if ref is not None:
        if start is not None or end is not None:
            raise ValueError("Choose either an evidence reference or local times")
        start, end = _times(video, ref)
    duration, has_audio = media.video_info(video)
    if start is None or not math.isfinite(start) or not 0 <= start < duration:
        raise ValueError("Start must be within the video")
    if kind == "audio" and not has_audio:
        raise ValueError("This video has no audio stream")
    if kind == "audio" and end is None:
        end = min(duration, start + 4)
    if end is not None and (
        not math.isfinite(end) or not start < end <= duration + 0.001
    ):
        raise ValueError("End must be after start and within the video")
    requested_end = min(duration, end) if end is not None else None
    stop = start
    if requested_end is not None:
        stop = min(requested_end, start + (32 / fps if kind == "frames" else 120))
    result = {"video": str(video.resolve()), "kind": kind, "start": start, "end": stop}
    if ref:
        result["ref"] = ref
    if requested_end is not None and stop < requested_end:
        result["next"] = {"start": stop, "end": requested_end}
    # Exclusive creation protects existing evidence, including concurrent readers' outputs.
    out.mkdir(parents=True, exist_ok=False)
    try:
        if kind == "audio":
            media.audio_chunk(video, start, stop, out / "audio.wav")
            result["file"] = "audio.wav"
        elif requested_end is None:
            timestamp = media.still_at(video, start, out / "0000.jpg")
            result["frames"] = [{"file": "0000.jpg", "time": timestamp}]
        else:
            count = max(1, math.ceil((stop - start) * fps - 1e-9))
            files = temporal.decode(video, start, count, fps, out)
            if not files:
                raise ValueError("No video frame at that time")
            result["frames"] = [
                {"file": f.name, "time": start + i / fps} for i, f in enumerate(files)
            ]
            if len(files) > 1:
                _contact_sheet(out, result["frames"])
                result["overview"] = "overview.jpg"
        manifest = out / "manifest.json"
        temp = out / "manifest.part"
        temp.write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        os.replace(temp, manifest)
    except BaseException:
        shutil.rmtree(out)
        raise
    return manifest
