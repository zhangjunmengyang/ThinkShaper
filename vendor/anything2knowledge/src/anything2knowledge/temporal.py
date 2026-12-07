"""Read bounded, uniformly sampled video clips before selecting tutorial evidence."""

import json
import math
import os
import shutil
import tempfile
from pathlib import Path

from PIL import Image, ImageChops

from . import media, providers


PROMPT = """观看这段连续视频，按顺序记录稳定画面及有意义的变化。讲课关注公式展开与回翻，录屏关注操作及反馈，实拍关注主体动作、先后与可见结果。
返回 JSON {"states":[{"start_frame":0,"sample_frame":0,"title":"页标题","visible":["逐字可见内容"],"change":""}]}。
帧号从 0 起。首状态从 0 开始，后续开始帧严格递增。每个 sample_frame 选该状态内最清楚、内容完整的一帧。
持续静止只返回一项，change 为空；忽略压缩噪声和切页叠化。动作或状态变化可在没有文字时写入 change。
没有标题时用空字符串。文本和讲解仅供定位，勿把只听到的内容说成画面可见。"""


def decode(path, start, count, fps, directory):
    # fps rounds frames on the clip-local grid. The last short clip may end
    # inside one sample interval, so round its EOF up to retain that interval.
    media.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-ss",
            str(start),
            "-threads",
            "1",
            "-i",
            str(path),
            "-an",
            "-filter_threads",
            "1",
            "-vf",
            f"fps={fps}:start_time=0:round=up:eof_action=pass,scale=w='min(1440,iw)':h=-2",
            "-frames:v",
            str(count),
            "-threads",
            "1",
            "-q:v",
            "3",
            "-start_number",
            "0",
            str(directory / "%04d.jpg"),
        ]
    )
    return sorted(directory.glob("*.jpg"))


def validate(result, n):
    states = result.get("states") if isinstance(result, dict) else None
    if not isinstance(states, list) or not states:
        raise ValueError("Missing video states")
    for i, state in enumerate(states):
        if not isinstance(state, dict):
            raise ValueError("Invalid video state")
        start, sample = state.get("start_frame"), state.get("sample_frame")
        if not (
            type(start) is int and type(sample) is int and 0 <= start <= sample < n
        ):
            raise ValueError("State cites a frame outside the clip")
        if (i == 0 and start != 0) or (i and start <= states[i - 1]["sample_frame"]):
            raise ValueError(
                "State spans must be ordered, disjoint and begin at frame 0"
            )
        if not all(isinstance(state.get(k), str) for k in ("title", "change")):
            raise ValueError("Invalid state title or change")
        visible = state.get("visible")
        if not isinstance(visible, list) or not all(
            isinstance(x, str) and x.strip() for x in visible
        ):
            raise ValueError("Invalid visible content")
    return states


def align_slide_samples(states, files, fps):
    """Only align when every named slide maps to one visibly stable run in order."""
    if len(states) < 2 or any(not s["title"].strip() for s in states):
        return states
    if any(a["title"] == b["title"] for a, b in zip(states, states[1:])):
        return states
    runs = []
    anchor = None
    for i, file in enumerate(files):
        with Image.open(file) as image:
            thumb = image.convert("L").resize((192, 108))
        if (
            anchor is None
            or sum(ImageChops.difference(anchor, thumb).histogram()[19:])
            > 0.008 * 192 * 108
        ):
            runs.append([i, i])
            anchor = thumb
        runs[-1][1] = i
    stable = [(a, b) for a, b in runs if b - a + 1 >= max(2, math.ceil(0.4 * fps))]
    if len(stable) != len(states):
        return states
    aligned = []
    for i, (state, (a, b)) in enumerate(zip(states, stable)):
        # A model can read both titles correctly but cite a frame from the
        # previous page. Anchor the image inside the measured plateau.
        sample = state["sample_frame"]
        aligned.append(
            {
                **state,
                "start_frame": a if i else 0,
                "sample_frame": sample if a <= sample <= b else (a + b) // 2,
                "alignment": "stable_frames",
            }
        )
    return aligned


def read_clip(args, path, work, first, count, speech):
    fps = args.video_fps
    start = first / fps
    dest = work / f"clip-{first:09d}"
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=work) as tmp:
            tmp = Path(tmp)
            decoded = decode(path, start, count, fps, tmp)
            n = len(decoded)
            states = []
            if n:
                end = start + n / fps
                excerpts = [
                    s["text"] for s in speech if s["end"] > start and s["start"] < end
                ]
                prompt = (
                    PROMPT
                    + f"\n输入 {n} 帧，编号 0–{n - 1}，帧率 {fps} fps，起点 {start} 秒。"
                    + "\n同期 ASR 文本 "
                    + json.dumps(excerpts, ensure_ascii=False)
                )
                for attempt in range(2):
                    try:
                        resp = providers.watch(
                            args.vision_url,
                            args.vision_model,
                            decoded,
                            fps,
                            prompt,
                            args.timeout,
                        )
                        states = align_slide_samples(validate(resp, n), decoded, fps)
                        break
                    except (KeyError, TypeError, ValueError) as err:
                        if attempt or str(err).startswith("Provider HTTP"):
                            raise
                        prompt += "\n上次响应无效，严格按给定的帧号和结构重新输出。"
            stage = tmp / "result"
            stage.mkdir()
            for state in states:
                name = f"{state['sample_frame']:04d}.jpg"
                shutil.copyfile(decoded[state["sample_frame"]], stage / name)
            (stage / "data.json").write_text(
                json.dumps({"frames": n, "states": states}, ensure_ascii=False)
            )
            os.rename(stage, dest)
    data = json.loads((dest / "data.json").read_text())
    return dest, data


def scan(args, path, duration, speech, work):
    fps, limit = args.video_fps, args.clip_frames
    total = math.ceil(duration * fps)
    frames = []
    audit = {"fps": fps, "clip_frame_limit": limit, "frames_sent": 0, "clips": 0}
    for first in range(0, total, limit):
        dest, data = read_clip(
            args, path, work, first, min(total - first, limit), speech
        )
        n = data["frames"]
        if not n:  # The container can have a longer audio tail.
            continue
        audit["clips"] += 1
        audit["frames_sent"] += n
        states = data["states"]
        for i, state in enumerate(states):
            idx = state["sample_frame"]
            until = states[i + 1]["start_frame"] if i + 1 < len(states) else n
            frame = {
                "start": (first + state["start_frame"]) / fps,
                "end": min(duration, (first + until) / fps),
                "time": (first + idx) / fps,
                "path": dest / f"{idx:04d}.jpg",
                "observation": {
                    **{k: state[k] for k in ("title", "visible", "change")},
                    "alignment": state.get("alignment", "model"),
                },
            }
            # Within a clip the model explicitly identified separate states.
            # Across two clips a static page often continues unchanged.
            if (
                i == 0
                and frames
                and frames[-1]["end"] == frame["start"]
                and not state["change"]
            ):
                prev = frames[-1]["observation"]
                if (
                    prev["title"] == state["title"]
                    and set(prev["visible"]) == set(state["visible"])
                    and media.same_screen(frames[-1]["path"], frame["path"])
                ):
                    frames[-1]["end"] = frame["end"]
                    continue
            frames.append(frame)
    if not frames:
        raise ValueError("Video produced no frames")
    return frames, audit
