"""Bounded media reads. Every timestamp is relative to the source video's start."""

import hashlib
import json
import math
import re
import subprocess
from fractions import Fraction

from PIL import Image, ImageChops, ImageFilter, ImageStat


def run(args):
    result = subprocess.run(args, capture_output=True, check=False)
    if result.returncode:
        raise ValueError(result.stderr.decode(errors="replace")[-1000:])
    return result.stdout


def video_info(path):
    raw = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            str(path),
        ]
    )
    info = json.loads(raw)
    streams = {s["codec_type"] for s in info["streams"]}
    seconds = float(info["format"]["duration"])
    if "video" not in streams or not math.isfinite(seconds) or seconds <= 0:
        raise ValueError("Input must have a video stream and finite duration")
    return seconds, "audio" in streams


def fingerprint(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


class NoPresentedFrame(ValueError):
    """No video sample was presented at the requested time."""


def still_at(video, time, image):
    """Keep the last presented frame at time, or the first source frame for None."""
    select = (
        "trim=end_frame=1"
        if time is None
        else f"trim=end={time + 0.1:.9f},select='lte(t,{time + 1e-9:.10f})'"
    )
    filters = select + ",scale=w='min(1440,iw)':h=-2,showinfo=checksum=0"
    result = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-nostats",
            "-loglevel",
            "info",
            "-ss",
            str(time or 0),
            "-noaccurate_seek",
            "-copyts",
            "-start_at_zero",
            "-threads",
            "1",
            "-i",
            str(video),
            "-map",
            "0:v:0",
            "-an",
            "-filter_threads",
            "1",
            "-vf",
            filters,
            "-fps_mode",
            "passthrough",
            "-threads",
            "1",
            "-update",
            "1",
            "-q:v",
            "3",
            "-y",
            str(image),
        ],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
        errors="replace",
    )
    if result.returncode:
        raise ValueError(result.stderr[-1000:])
    # pts_time can be rounded in the ffmpeg log; the integer PTS and time base are exact.
    base = re.search(r"config in time_base:\s*(\d+/\d+)", result.stderr)
    stamps = re.findall(r"\bn:\s*\d+\s+pts:\s*(-?\d+)", result.stderr)
    if not image.is_file() or not stamps or not base:
        raise NoPresentedFrame("No presented video frame at that time")
    return float(int(stamps[-1]) * Fraction(base[1]))


def audio_chunk(path, start, end, dest):
    run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-ss",
            str(start),
            "-threads",
            "1",
            "-i",
            str(path),
            "-t",
            str(end - start),
            "-map",
            "0:a:0",
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            str(dest),
        ]
    )


def same_screen(left, right):
    with Image.open(left) as a, Image.open(right) as b:
        # Detect localized changes in a formula as well as whole-slide changes.
        size = (320, 180)
        diff = ImageChops.difference(
            a.convert("L").resize(size), b.convert("L").resize(size)
        )
        for y in range(0, size[1], 30):
            for x in range(0, size[0], 40):
                hist = diff.crop((x, y, x + 40, y + 30)).histogram()
                if sum(hist[20:]) >= 36:
                    return False
    return True


def sample_frames(path, seconds, step, directory):
    """Group similar consecutive frames. Keep the sharpest real frame in each run."""
    directory.mkdir(parents=True, exist_ok=True)
    candidates = []
    anchor = None
    best_quality = -1
    for i in range(math.ceil(seconds / step)):
        t = i * step
        file = directory / f"{round(t * 1000):012d}.jpg"
        if not file.exists():
            data = run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-ss",
                    str(t),
                    "-threads",
                    "1",
                    "-i",
                    str(path),
                    "-frames:v",
                    "1",
                    "-an",
                    "-filter_threads",
                    "1",
                    "-vf",
                    "scale=w='min(1280,iw)':h=-2",
                    "-threads",
                    "1",
                    "-q:v",
                    "3",
                    "-f",
                    "image2pipe",
                    "-c:v",
                    "mjpeg",
                    "pipe:1",
                ]
            )
            if not data and i:
                continue  # An audio tail can extend beyond the final video frame.
            if not data:
                raise ValueError("Video produced no frames")
            partial = file.with_suffix(".part")
            partial.write_bytes(data)
            partial.replace(file)
        with Image.open(file) as image:
            thumb = image.convert("L").resize((192, 108))
        quality = ImageStat.Stat(thumb.filter(ImageFilter.FIND_EDGES)).var[0]
        changed = True
        if anchor is not None:
            diff = ImageChops.difference(thumb, anchor)
            hist = diff.histogram()
            # Small line reveals change only a fraction of a slide.
            changed = sum(hist[19:]) / (192 * 108) > 0.008
        if changed:
            candidates.append({"start": t, "end": t, "time": t, "path": file})
            anchor, best_quality = thumb, quality
        row = candidates[-1]
        row["end"] = min(t + step, seconds)
        if quality > best_quality:
            row.update(time=t, path=file)
            best_quality = quality
    return candidates
