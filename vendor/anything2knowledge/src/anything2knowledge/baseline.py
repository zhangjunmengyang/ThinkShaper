"""A lossless timeline view over analysis-video's accepted frames and prepared ASR."""

import json
import math
import tempfile
from bisect import bisect_right
from importlib.metadata import version
from pathlib import Path

from . import media
from .pipeline import dump
from .timeline import _source_url


def read_speech(path, source_id, duration):
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        if data.get("source_id") not in (None, source_id):
            raise ValueError("Transcript belongs to a different video")
        data = data["segments"]
    if not isinstance(data, list):
        raise TypeError("Expected an array of timestamped segments")
    rows = []
    ids = set()
    for i, segment in enumerate(data, 1):
        start, end = segment["start"], segment["end"]
        if not (
            0 <= start < end <= duration + 0.001 and isinstance(segment["text"], str)
        ):
            raise ValueError(f"Invalid transcript segment {i}")
        row = {"id": f"S{i:06d}", "timing": "imported", **segment}
        if not isinstance(row["id"], str) or not row["id"] or row["id"] in ids:
            raise ValueError(f"Invalid or duplicate transcript ID at segment {i}")
        ids.add(row["id"])
        rows.append(row)
    return sorted(rows, key=lambda row: row["start"])


def event_index(periods, frames, segments, duration):
    events = []
    screens = []

    def append(kind, start, end):
        event = {
            "id": f"E{len(events) + 1:06d}",
            "kind": kind,
            "start": start,
            "end": end,
            "frame_ids": [],
            "speech_ids": [],
        }
        events.append(event)
        return event

    cursor = 0.0
    for start, end in periods:
        if cursor < start:
            append("gap", cursor, start)
        screens.append(append("screen", start, end))
        cursor = end
    if cursor < duration:
        append("gap", cursor, duration)
    for frame in frames:
        screen = screens[frame.pop("screen")]
        frame["event_id"] = screen["id"]
        screen["frame_ids"].append(frame["id"])

    ends = [e["end"] for e in events]
    for s in segments:
        index = bisect_right(ends, s["start"])
        while index < len(events) and events[index]["start"] < s["end"]:
            events[index]["speech_ids"].append(s["id"])
            index += 1
    return events


def build_baseline(
    video, transcript, output, title=None, source_url=None, source_offset=0.0
):
    try:
        from analysis_video import align, split
        from analysis_video import frames as detector
    except ImportError as exc:
        raise ValueError(
            "Install the baseline extra with pip install './video[baseline]' (Python 3.11+)"
        ) from exc
    if not math.isfinite(source_offset) or source_offset < 0:
        raise ValueError("source-offset must be finite and nonnegative")
    if source_url and not _source_url(source_url, 0):
        raise ValueError("source-url must be an http(s) playback URL")
    video, output = video.resolve(), output.resolve()
    if output.exists():
        raise ValueError(f"Output already exists: {output}")
    duration, _ = media.video_info(video)
    source_id = media.fingerprint(video)
    segments = read_speech(transcript, source_id, duration)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        prefix=".a2k-baseline-", dir=output.parent
    ) as workdir:
        work = Path(workdir)
        bundle = work / "bundle"
        remux = split.split_media(video, work)
        build = detector.build_frames(remux.video, bundle, cache_dir=work)
        periods = align.attach_dialogue(
            build["records"], [], build["duration"], build["events"]
        )
        frames = []
        for record in build["records"]:
            if record["status"] == "accepted":
                frames.append(
                    {
                        "id": f"F{len(frames) + 1:06d}",
                        "time": record["time"],
                        "image": record["image"],
                        "screen": record["screen"],
                    }
                )
        duration = max(duration, build["duration"])
        events = event_index(periods, frames, segments, duration)
        source = {
            "id": source_id,
            "title": title or video.stem,
            "duration": duration,
            "uri": source_url,
            "offset_seconds": source_offset,
        }
        dump(
            bundle / "baseline.json",
            {
                "schema": "a2k.baseline/1",
                "source": source,
                "extractor": {
                    "name": "analysis-video",
                    "version": version("analysis-video"),
                    "params": build["params"],
                },
                "frames": frames,
            },
        )
        dump(bundle / "transcript.json", {"source_id": source_id, "segments": segments})
        with (bundle / "events.jsonl").open("w", encoding="utf-8") as file:
            for event in events:
                file.write(json.dumps(event, ensure_ascii=False) + "\n")
        bundle.rename(output)
    return output


def _evidence(bundle, start, end, clock):
    index = json.loads((bundle / "baseline.json").read_text(encoding="utf-8"))
    source = index["source"]
    if clock == "source":
        start -= source["offset_seconds"]
        if end is not None:
            end -= source["offset_seconds"]
    if end is None:
        if not 0 <= start < source["duration"]:
            raise ValueError("Time must be within the video")
    elif not (0 <= start < end <= source["duration"] + 1e-9):
        raise ValueError("Time range must be within the video and start before end")

    transcript = json.loads((bundle / "transcript.json").read_text(encoding="utf-8"))
    if transcript["source_id"] != source["id"]:
        raise ValueError("Transcript belongs to a different video")

    def overlaps(row):
        if end is None:
            return row["start"] <= start < row["end"]
        return row["end"] > start and row["start"] < end

    with (bundle / "events.jsonl").open(encoding="utf-8") as f:
        events = [e for e in map(json.loads, f) if overlaps(e)]
    context_ids = {fid for e in events for fid in e["frame_ids"]}
    frames, context = [], []
    for frame in index["frames"]:
        if frame["time"] == start or (end is not None and start < frame["time"] < end):
            frames.append(frame)
        elif frame["id"] in context_ids:
            context.append(frame)
    return {
        "source": source,
        "clip_range": [start, end],
        "events": events,
        "frames": frames,
        "context_frames": context,
        "speech": [s for s in transcript["segments"] if overlaps(s)],
    }


def read_range(bundle, start, end, clock="clip"):
    return _evidence(bundle, start, end, clock)


def read_at(bundle, time, clock="clip"):
    evidence = _evidence(bundle, time, None, clock)
    time = evidence["clip_range"][0]
    source = evidence["source"]
    event = next(iter(evidence["events"]), None)
    exact = next(iter(evidence["frames"]), None)
    frame = exact
    basis = "sample" if exact else "replay"
    if frame is None and event and event["kind"] == "screen":
        frame = max(
            (
                f
                for f in evidence["context_frames"]
                if event["start"] <= f["time"] <= time
            ),
            key=lambda f: f["time"],
            default=None,
        )
        if frame is not None:
            basis = "prior_in_screen"
    return {
        "source": source,
        "clip_time": time,
        "event": event,
        "speech": evidence["speech"],
        "frame": frame,
        "basis": basis,
        "replay_ref": f"{source['id']}#t={time}",
    }
