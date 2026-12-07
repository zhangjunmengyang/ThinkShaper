"""Propose source frames with a bounded thumbnail scan, then reopen exact source PTS."""

import json
import subprocess
import tempfile
from itertools import pairwise

from PIL import Image, ImageChops

from . import media

SIZE = (256, 144)


def difference(left, right):
    # Averaging the most changed tiles makes a small line or menu detectable.
    tiles = (
        ImageChops.difference(left, right)
        .convert("L")
        .resize((16, 12), Image.Resampling.BOX)
    )
    values = sorted(tiles.tobytes(), reverse=True)
    return sum(values[:4]) / 4


def thumbnails(path, fps):
    command = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-threads",
        "1",
        "-i",
        str(path),
        "-map",
        "0:v:0",
        "-an",
        "-filter_threads",
        "1",
        "-vf",
        f"fps={fps}:start_time=0:round=up:eof_action=pass,scale=256:144",
        "-pix_fmt",
        "rgb24",
        "-threads",
        "1",
        "-f",
        "rawvideo",
        "-",
    ]
    size = SIZE[0] * SIZE[1] * 3
    with (
        tempfile.TemporaryFile() as errors,
        subprocess.Popen(command, stdout=subprocess.PIPE, stderr=errors) as process,
    ):
        try:
            while raw := process.stdout.read(size):
                if len(raw) != size:
                    raise ValueError("Incomplete thumbnail from FFmpeg")
                yield Image.frombytes("RGB", SIZE, raw)
            if process.wait():
                errors.seek(0)
                raise ValueError(errors.read().decode(errors="replace")[-1000:])
        finally:
            process.stdout.close()
            if process.poll() is None:
                process.kill()


def proposals(images, fps):
    """Preserve short distinct states and both sides of settled visual changes."""
    times = set()
    count = 0
    anchor = None
    last_refresh = 0
    start = 0

    def keep_run(stop):
        # Move inside a plateau to avoid capturing the first transition frame.
        sample = min(start + round(0.375 * fps), (start + stop) // 2)
        if start or difference(anchor, previous) >= 0.25:
            times.add(sample)
        if stop - start >= fps and difference(anchor, previous) >= 0.25:
            times.add(max(sample, stop - max(1, fps // 3)))
            times.add(stop)

    for index, current in enumerate(images):
        count = index + 1
        if anchor is None:
            anchor = previous = current
            times.add(0)
        elif difference(anchor, current) >= 3:
            keep_run(index - 1)
            start, anchor, last_refresh = index, current, index
        elif index - last_refresh >= 12 * fps:
            times.add(index)
            last_refresh = index
        previous = current
    if not count:
        raise ValueError("Video produced no frames")
    keep_run(count - 1)
    if start or difference(anchor, previous) >= 0.25:
        times.add(count - 1)
    return [index / fps for index in sorted(times)], count


def capture(path, folder, seconds, known):
    """Resolve a requested time to a displayed source frame, deduplicating by PTS."""
    stamp = "first" if seconds is None else str(round(seconds * 1_000_000))
    file = folder / f"request-{stamp}.jpg"
    actual = media.still_at(path, seconds, file)
    fid = f"F{round(actual * 1_000_000):012d}"
    if fid in known:
        file.unlink()
        return known[fid]
    target = folder / f"{fid}.jpg"
    file.replace(target)
    known[fid] = {
        "id": fid,
        "time": actual,
        "start": actual,
        "end": actual,
        "path": target,
    }
    return known[fid]


def intervals(frames, duration):
    ordered = sorted(frames, key=lambda f: f["time"])
    for left, right in pairwise(ordered):
        left["end"] = right["time"]
    ordered[-1]["end"] = duration
    return ordered


def scan(path, duration, fps, work):
    manifest = work / "candidates.json"
    folder = work / "candidates"
    if manifest.is_file():
        data = json.loads(manifest.read_text())
        return [{**f, "path": folder / f["path"]} for f in data["frames"]], data[
            "audit"
        ]
    folder.mkdir(exist_ok=True)
    times, count = proposals(thumbnails(path, fps), fps)
    known = {}
    first = capture(path, folder, None, known)
    for seconds in times:
        if first["time"] < seconds < duration:
            capture(path, folder, seconds, known)
    frames = intervals(known.values(), duration)
    audit = {
        "mode": "adaptive",
        "probe_fps": fps,
        "thumbnail_frames": count,
        "candidate_frames": len(frames),
    }
    data = {"frames": [{**f, "path": f["path"].name} for f in frames], "audit": audit}
    draft = manifest.with_suffix(".part")
    draft.write_text(json.dumps(data))
    draft.replace(manifest)
    return frames, audit
