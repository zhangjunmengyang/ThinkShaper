import argparse
import json
import math
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

from .baseline import build_baseline, read_at, read_range
from .pipeline import asr_only, build
from .reading import reading_windows
from .replay import read_media
from .search import find, search_evidence
from .timeline import render_tutorial


def main(argv=None):
    p = argparse.ArgumentParser(
        prog="a2k",
        description="Compile videos into chronological knowledge with traceable evidence.",
    )
    sub = p.add_subparsers(dest="command", required=True)
    baseline = sub.add_parser(
        "baseline", help="Index all analysis-video keyframes and timed ASR"
    )
    baseline.add_argument("video", type=Path)
    baseline.add_argument("-o", "--output", required=True, type=Path)
    baseline.add_argument(
        "--transcript", required=True, type=Path, help="Prepared A2K ASR JSON"
    )
    baseline.add_argument("--title")
    baseline.add_argument("--source-url")
    baseline.add_argument("--source-offset", type=float, default=0.0)
    point = sub.add_parser("at", help="Look up evidence available at one video time")
    point.add_argument("bundle", type=Path)
    point.add_argument("time", type=float)
    point.add_argument("--clock", choices=("clip", "source"), default="clip")
    span = sub.add_parser(
        "range", help="Read a half-open interval from a baseline bundle"
    )
    span.add_argument("bundle", type=Path)
    span.add_argument("--start", type=float, required=True)
    span.add_argument("--end", type=float, required=True)
    span.add_argument("--clock", choices=("clip", "source"), default="clip")
    span.add_argument(
        "--images-per-window",
        type=int,
        help="Add a representative reading set per 120 seconds",
    )
    cmd = sub.add_parser("compile")
    cmd.add_argument("video", type=Path)
    cmd.add_argument("-o", "--output", type=Path, required=True)
    cmd.add_argument("--title")
    cmd.add_argument("--source-url", help="Original playback URL for tutorial links")
    cmd.add_argument(
        "--transcript",
        type=Path,
        help="Optional JSON segments [{start,end,text}] in source seconds",
    )
    for role in ["asr", "vision"]:
        cmd.add_argument(
            f"--{role}-url",
            default=os.getenv(f"A2K_{role.upper()}_URL"),
            help="API base URL including /v1",
        )
        cmd.add_argument(
            f"--{role}-model", default=os.getenv(f"A2K_{role.upper()}_MODEL")
        )
    cmd.add_argument(
        "--mode",
        choices=["images", "sushi"],
        default=None,
        help="Vision backend: Sushi or a standard multi-image endpoint",
    )
    cmd.add_argument(
        "--sampling",
        choices=("adaptive", "uniform"),
        help="Adaptive source-grounded evidence (default), or the original sampler",
    )
    cmd.add_argument(
        "--video-fps",
        type=int,
        choices=[4, 8],
        default=None,
        help="Adaptive thumbnail ceiling (default 8 fps), or uniform Sushi video rate (default 4 fps)",
    )
    cmd.add_argument(
        "--clip-frames",
        type=int,
        choices=range(4, 33),
        metavar="4..32",
        default=None,
        help="Candidate window budget (adaptive caps at 16), or maximum uniform video clip frames (default 32)",
    )
    cmd.add_argument(
        "--cache", type=Path, help="Directory for reusable private intermediate results"
    )
    cmd.add_argument(
        "--audio-chunk", type=int, default=90, help="ASR request seconds (5–120)"
    )
    cmd.add_argument(
        "--sample-step",
        type=float,
        default=None,
        help="Images mode only: seconds between slide samples (default 3; range 0.5–60)",
    )
    cmd.add_argument(
        "--window",
        type=int,
        default=75,
        help="Maximum semantic window in seconds (2–240)",
    )
    cmd.add_argument(
        "--timeout", type=int, default=240, help="Timeout for a single model request"
    )
    cmd.add_argument(
        "--source-offset",
        type=float,
        default=0.0,
        help="Start of this extracted clip in the original playback URL, in seconds",
    )
    audio = sub.add_parser(
        "transcribe", help="Run only ASR, save timestamped speech and exit"
    )
    audio.add_argument("video", type=Path)
    audio.add_argument("-o", "--output", type=Path, required=True)
    audio.add_argument("--asr-url", default=os.getenv("A2K_ASR_URL"))
    audio.add_argument("--asr-model", default=os.getenv("A2K_ASR_MODEL"))
    audio.add_argument("--audio-chunk", type=int, default=90)
    audio.add_argument("--timeout", type=int, default=240)
    audio.add_argument("--cache", type=Path)
    audio.set_defaults(transcript=None)
    lookup = sub.add_parser(
        "find", help="Find matching knowledge atoms with neighboring context"
    )
    lookup.add_argument("bundle", type=Path)
    lookup.add_argument("query")
    lookup.add_argument("--limit", type=int, default=5)
    lookup.add_argument("--neighbors", type=int, default=1)
    search = sub.add_parser(
        "search", help="Search timestamped ASR and screen observations"
    )
    search.add_argument(
        "source", type=Path, help="Transcript JSON or compiled bundle directory"
    )
    search.add_argument("query")
    search.add_argument("--limit", type=int, default=10)
    replay = sub.add_parser(
        "read-media", help="Reopen a video as timed frames or a WAV excerpt"
    )
    replay.add_argument("video", type=Path)
    location = replay.add_mutually_exclusive_group(required=True)
    location.add_argument("--ref", help="Source-bound reference returned by search")
    location.add_argument("--start", type=float, help="Local video time in seconds")
    replay.add_argument("--end", type=float, help="Exclusive end, for use with --start")
    replay.add_argument("--kind", choices=("frames", "audio"), default="frames")
    replay.add_argument("--fps", type=int, choices=(4, 8), default=4)
    replay.add_argument(
        "-o", "--output", type=Path, required=True, help="New output directory"
    )
    render = sub.add_parser("render", help="Refresh tutorial.md from the edited atoms")
    render.add_argument("bundle", type=Path)
    args = p.parse_args(argv)
    if args.command in ("baseline", "range", "at"):
        try:
            if args.command == "baseline":
                print(
                    build_baseline(
                        args.video,
                        args.transcript,
                        args.output,
                        args.title,
                        args.source_url,
                        args.source_offset,
                    )
                )
            elif args.command == "at":
                print(
                    json.dumps(
                        read_at(args.bundle, args.time, args.clock), ensure_ascii=False
                    )
                )
            else:
                evidence = read_range(args.bundle, args.start, args.end, args.clock)
                if args.images_per_window is not None:
                    evidence["reading_windows"] = reading_windows(
                        args.bundle, evidence, args.images_per_window
                    )
                print(json.dumps(evidence, ensure_ascii=False))
        except (OSError, ValueError, KeyError, TypeError) as e:
            p.exit(1, f"a2k: {e}\n")
        return 0
    if args.command in ("find", "search", "read-media", "render"):
        try:
            if args.command == "render":
                print(render_tutorial(args.bundle))
            elif args.command == "read-media":
                print(
                    read_media(
                        args.video,
                        args.output,
                        kind=args.kind,
                        ref=args.ref,
                        start=args.start,
                        end=args.end,
                        fps=args.fps,
                    )
                )
            else:
                records = (
                    find(args.bundle, args.query, args.limit, args.neighbors)
                    if args.command == "find"
                    else search_evidence(args.source, args.query, args.limit)
                )
                for record in records:
                    print(json.dumps(record, ensure_ascii=False))
        except (OSError, ValueError, KeyError, TypeError) as e:
            p.exit(1, f"a2k: {e}\n")
        return 0
    if args.command == "transcribe":
        try:
            print(asr_only(args))
        except (OSError, ValueError, KeyError, TypeError) as e:
            p.exit(1, f"a2k: {e}\n")
        return 0
    args.sampling = args.sampling or (
        "uniform" if args.sample_step is not None else "adaptive"
    )
    if args.sampling == "adaptive" and args.sample_step is not None:
        p.error("--sample-step requires uniform image sampling")
    if args.mode is None:
        args.mode = (
            "sushi"
            if (
                args.video_fps
                or args.clip_frames
                or "sushi" in (args.vision_model or "").lower()
            )
            else "images"
        )
    if args.mode == "sushi" and args.sample_step is not None:
        p.error(
            "--sample-step controls sparse images. For Sushi use --video-fps 4 or 8."
        )
    if (
        args.mode == "images"
        and args.sampling == "uniform"
        and (args.video_fps or args.clip_frames)
    ):
        p.error("--video-fps and --clip-frames require --mode sushi")
    args.video_fps = args.video_fps or (8 if args.sampling == "adaptive" else 4)
    args.clip_frames = args.clip_frames or 32
    if args.sample_step is None:
        args.sample_step = 3
    if not math.isfinite(args.source_offset) or args.source_offset < 0:
        p.error("source-offset must be a finite nonnegative number")
    if args.source_url and urlsplit(args.source_url).scheme not in ("http", "https"):
        p.error("source-url must be an http(s) playback URL")
    try:
        print(build(args))
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"a2k: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
