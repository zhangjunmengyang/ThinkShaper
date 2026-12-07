"""Compile source-relative evidence and a Chinese illustrated tutorial offline."""

from __future__ import annotations

import json
import shutil
import string
import tempfile
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from operator import itemgetter
from pathlib import Path
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit


def _title_key(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def _source_url(uri, seconds, offset=0):
    seconds += offset
    if not uri or any(ord(c) < 32 or ord(c) == 127 for c in uri):
        return None
    try:
        parts = urlsplit(uri)
        host = parts.hostname
        if parts.scheme not in {"http", "https"} or not host:
            return None
        if "\\" in parts.netloc or any(c.isspace() for c in parts.netloc):
            return None
        _ = parts.port  # Reject malformed ports before emitting a link.
    except ValueError:
        return None

    platforms = ("youtube.com", "youtu.be", "bilibili.com", "b23.tv")
    query = parts.query
    if any(host == domain or host.endswith("." + domain) for domain in platforms):
        params = [
            (k, v)
            for k, v in parse_qsl(query, keep_blank_values=True)
            if k not in {"t", "start", "time_continue"}
        ]
        query = urlencode([*params, ("t", int(seconds))])
        fragment = ""
    else:
        fragment = "t=" + format(Decimal(str(seconds)), "f")

    return urlunsplit(
        (
            parts.scheme,
            quote(parts.netloc, safe="[]:@%"),
            quote(parts.path, safe="/%:@!$&*+,;=-._~"),
            quote(query, safe="/?%:@!$&*+,;=-._~"),
            fragment,
        )
    )


def _unique_frames(frames):
    unique = {}
    for frame in sorted(frames, key=itemgetter("id", "start", "end")):
        frame_id = frame["id"]
        if frame_id not in unique:
            unique[frame_id] = dict(frame)
            continue
        original = unique[frame_id]
        if (
            frame["path"] != original["path"]
            or frame["time"] != original["time"]
            or frame["start"] > original["end"]
        ):
            raise ValueError(
                f"Conflicting capture or state window for frame {frame_id!r}"
            )
        original["end"] = max(original["end"], frame["end"])
    return unique


@dataclass
class _State:
    visit: dict
    title: str
    content: frozenset[str]


def _recognition(observations):
    """Use a single covering observation. Never union competing descriptions."""
    titles = {_title_key(title) for title, _ in observations}
    titles.discard("")
    if len(titles) != 1:
        return "", frozenset()
    (title_key,) = titles
    candidates = []
    for title, visible in observations:
        # Preserve case, subscripts and symbols in graph labels and formulas.
        content = frozenset(
            " ".join(unicodedata.normalize("NFC", item).split())
            for item in visible
            if _title_key(item) not in {"", title_key}
        )
        candidates.append((title, content))
    # Empty titles can supply corroborating content, but a representative
    # observation must itself contain the title and all the comparable items.
    observed = frozenset().union(*(content for _, content in candidates))
    for title, content in candidates:
        if _title_key(title) and content == observed:
            return title, content
    return next(title for title, _ in candidates if _title_key(title)), frozenset()


def _group_builds(states):
    groups = []
    by_title = defaultdict(lambda: defaultdict(list))
    for state in states:
        if state.content:
            by_title[_title_key(state.title)][state.content].append(state)
        else:
            groups.append([state])

    for versions in by_title.values():
        # On a simple build chain every version is comparable with the same
        # peers. At a fork the shared partial cannot identify either branch.
        chains = defaultdict(list)
        for content, visits in versions.items():
            peers = frozenset(
                other for other in versions if content <= other or other <= content
            )
            chains[peers].extend(visits)
        groups.extend(chains.values())
    return groups


_RASTER_SUFFIXES = {
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".avif",
    ".bmp",
    ".tif",
    ".tiff",
}


def _compile_slides(frames, batches, uri, offset=0):
    observations = {frame_id: set() for frame_id in frames}
    page_readings = defaultdict(set)
    for batch in batches:
        for obs in batch.get("page_observations", []):
            page_readings[obs["frame_id"]].add((obs["title"], tuple(obs["visible"])))
        for obs in batch["observations"]:
            observations[obs["frame_id"]].add((obs["title"], tuple(obs["visible"])))

    states = []
    ordered = sorted(frames.values(), key=itemgetter("time", "start", "end", "id"))
    for index, frame in enumerate(ordered, 1):
        frame_id = frame["id"]
        variants = sorted(observations[frame_id])
        # Claim-specific evidence describes only a detail. Compare slide builds
        # using full-page readings when the adaptive reader supplied them.
        title, content = _recognition(sorted(page_readings[frame_id]) or variants)
        suffix = frame["path"].suffix.lower()
        if suffix not in _RASTER_SUFFIXES:
            suffix = ".img"
        states.append(
            _State(
                {
                    "frame_id": frame_id,
                    **(
                        {"video_observation": frame["observation"]}
                        if "observation" in frame
                        else {}
                    ),
                    "time": frame["time"],
                    "start": frame["start"],
                    "end": frame["end"],
                    "image": f"assets/frame-{index:06d}{suffix}",
                    "source_url": _source_url(uri, frame["time"], offset),
                    "observations": [
                        {"title": t, "visible": list(v)} for t, v in variants
                    ],
                },
                title,
                content,
            )
        )

    def capture_order(state):
        return itemgetter("time", "start", "end", "frame_id")(state.visit)

    groups = [sorted(group, key=capture_order) for group in _group_builds(states)]
    slides = []
    cited_frames = {}
    for index, group in enumerate(sorted(groups, key=lambda g: capture_order(g[0])), 1):
        slide_id = f"slide-{index:06d}"
        fullest = max(group, key=lambda s: (len(s.content), capture_order(s)))
        slides.append(
            {
                "id": slide_id,
                "title": fullest.title,
                "most_complete_observed": {
                    k: fullest.visit[k]
                    for k in ("frame_id", "time", "image", "source_url")
                },
                "visits": [state.visit for state in group],
            }
        )
        for state in group:
            evidence = {k: v for k, v in state.visit.items() if k != "observations"}
            cited_frames[evidence["frame_id"]] = {"slide_id": slide_id, **evidence}
    return slides, cited_frames


def _compile_atoms(source, speech, batches, frames):
    utterances = {}
    for utterance in speech:
        excerpt = {k: utterance[k] for k in ("id", "start", "end", "text", "timing")}
        excerpt["source_url"] = _source_url(
            source["uri"], excerpt["start"], source.get("offset_seconds", 0)
        )
        utterances[excerpt["id"]] = excerpt

    rows = {}
    for batch in batches:
        for atom in batch["atoms"]:
            audible = sorted(
                (utterances[i] for i in set(atom["speech_ids"])),
                key=itemgetter("start", "end", "id"),
            )
            visual = sorted(
                (frames[i] for i in set(atom["frame_ids"])),
                key=itemgetter("time", "start", "end", "frame_id"),
            )
            if "frame_notes" in atom:
                visual = [
                    dict(f, shows=atom["frame_notes"][f["frame_id"]]) for f in visual
                ]
            evidence = audible or visual
            if audible and "frame_notes" in atom:
                evidence = audible + [
                    {"start": f["time"], "end": f["time"]} for f in visual
                ]
            if not evidence:
                raise ValueError("An atom must cite at least one utterance or frame")
            start = min(item["start"] for item in evidence)
            end = max(item["end"] for item in evidence)
            key = (
                start,
                end,
                tuple(u["id"] for u in audible),
                tuple(f["frame_id"] for f in visual),
                atom["title"],
                atom["explanation"],
            )
            if key in rows:
                rows[key]["keywords"].update(atom["keywords"])
                continue
            rows[key] = {
                "title": atom["title"],
                "explanation": atom["explanation"],
                "source_id": source["id"],
                "start": start,
                "end": end,
                "source_url": _source_url(
                    source["uri"], start, source.get("offset_seconds", 0)
                ),
                "speech": audible,
                "frames": visual,
                "keywords": set(atom["keywords"]),
            }

    atoms = []
    for index, key in enumerate(sorted(rows), 1):
        row = rows[key]
        row["keywords"] = sorted(row["keywords"])
        atoms.append(
            {
                "id": f"atom-{index:06d}",
                "previous_atom_id": atoms[-1]["id"] if atoms else None,
                **row,
            }
        )
    return atoms


_MARKDOWN_ESCAPES = str.maketrans(
    {
        **{c: "\\" + c for c in string.punctuation},
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
    }
)


def _literal(text):
    return " ".join(text.split()).translate(_MARKDOWN_ESCAPES)


def _time_link(seconds, url):
    milliseconds = int(Decimal(str(seconds)) * 1000)
    minutes, ms = divmod(milliseconds, 60000)
    hours, minutes = divmod(minutes, 60)
    secs, ms = divmod(ms, 1000)
    label = f"{hours:02}:{minutes:02}:{secs:02}.{ms:03}"
    return f"[{label}]({url.replace('&', '&amp;')})" if url else label


def _tutorial(source, atoms, slides):
    lines = [
        f"# {_literal(source['title'])} · 图文教程",
        "",
        f"来源 SHA-256　{_literal(source['id'])}",
        "",
    ]
    by_slide = {slide["id"]: slide for slide in slides}
    figures = {}

    def show_frame(frame, label, alt, title):
        time = _time_link(frame["time"], frame["source_url"])
        image = frame["image"]
        if image in figures:
            number = figures[image]
            lines.extend(
                [f"[见图 {number}](#a2k-figure-{number}) · {label}　{time}", ""]
            )
            return
        number = len(figures) + 1
        figures[image] = number
        lines.extend(
            [
                f'<a id="a2k-figure-{number}"></a>',
                "",
                f"图 {number} · {label}　{time}　{title}".rstrip(),
                "",
                f"![{alt}]({image})",
                "",
            ]
        )

    if not atoms:
        lines.append("没有带证据的知识条目。")
    for index, atom in enumerate(atoms, 1):
        start = _time_link(atom["start"], atom["source_url"])
        end = _time_link(
            atom["end"],
            _source_url(source["uri"], atom["end"], source.get("offset_seconds", 0)),
        )
        lines.extend(
            [
                f"## {index}. {_literal(atom['title'])}",
                "",
                f"来源时段　{start} 至 {end}",
                "",
                _literal(atom["explanation"]),
                "",
            ]
        )
        cited = {frame["frame_id"] for frame in atom["frames"]}
        comparisons = {}
        for frame in atom["frames"]:
            slide = by_slide[frame["slide_id"]]
            best = slide["most_complete_observed"]
            same = best["frame_id"] == frame["frame_id"]
            label = "引用画面（也是本组已观察到的最完整画面）" if same else "引用画面"
            show_frame(frame, label, "引用画面", _literal(slide["title"]))
            if frame.get("shows"):
                lines.extend([_literal(frame["shows"]), ""])
            if "shows" not in frame and best["frame_id"] not in cited:
                comparisons[slide["id"]] = slide
        for slide in comparisons.values():
            show_frame(
                slide["most_complete_observed"],
                "同组对照 · 已观察到的最完整画面",
                "已观察到的最完整画面",
                _literal(slide["title"]),
            )
        if atom["speech"]:
            lines.extend(["<details><summary>查看原声逐句证据</summary>", ""])
        for utterance in atom["speech"]:
            start = _time_link(utterance["start"], utterance["source_url"])
            end = _time_link(
                utterance["end"],
                _source_url(
                    source["uri"], utterance["end"], source.get("offset_seconds", 0)
                ),
            )
            lines.extend([f"语音原文　{start} 至 {end}", ""])
            for line in utterance["text"].splitlines():
                lines.append("> " + line.translate(_MARKDOWN_ESCAPES))
            lines.append("")
        if atom["speech"]:
            lines.extend(["</details>", ""])
    return "\n".join(lines).rstrip() + "\n"


def render_tutorial(bundle: Path):
    """Refresh the human-readable tutorial after an agent edits the atoms."""
    catalog = json.loads((bundle / "slides.json").read_text(encoding="utf-8"))
    source = catalog["source"]
    transcript = json.loads((bundle / "transcript.json").read_text(encoding="utf-8"))
    if transcript["source_id"] != source["id"]:
        raise ValueError("Transcript and slide catalog refer to different videos")
    speech = {
        s.get("id", f"S{i:06d}"): s for i, s in enumerate(transcript["segments"], 1)
    }
    frames = {
        v["frame_id"]: {**v, "slide_id": slide["id"]}
        for slide in catalog["slides"]
        for v in slide["visits"]
    }
    with (bundle / "atoms.jsonl").open(encoding="utf-8") as stream:
        atoms = [json.loads(line) for line in stream if line.strip()]
    for atom in atoms:
        if atom["source_id"] != source["id"] or not (atom["speech"] or atom["frames"]):
            raise ValueError(f"Atom {atom['id']} needs evidence from this video")
        for quote in atom["speech"]:
            original = speech.get(quote["id"])
            if original is None or any(
                quote[k] != original[k] for k in ("text", "start", "end")
            ):
                raise ValueError(
                    f"Quote {quote['id']} differs from the source transcript"
                )
        for frame in atom["frames"]:
            visit = frames.get(frame["frame_id"])
            if visit is None or any(
                frame[k] != visit[k]
                for k in ("slide_id", "image", "time", "start", "end")
            ):
                raise ValueError(
                    f"Frame {frame['frame_id']} differs from the source index"
                )
    if any(a["start"] > b["start"] for a, b in zip(atoms, atoms[1:])):
        raise ValueError("Atoms must be in chronological order")
    content = _tutorial(source, atoms, catalog["slides"])
    target = bundle / "tutorial.md"
    with tempfile.TemporaryDirectory(dir=bundle) as folder:
        draft = Path(folder) / "tutorial.md"
        draft.write_text(content, encoding="utf-8")
        draft.replace(target)
    return target


def compile_timeline(source, frames, speech, batches, out: Path) -> None:
    """Write atoms.jsonl, slides.json, tutorial.md and local images into empty out."""
    frames_by_id = _unique_frames(frames)
    batches = list(batches)
    slides, cited_frames = _compile_slides(
        frames_by_id, batches, source["uri"], source.get("offset_seconds", 0)
    )
    atoms = _compile_atoms(source, speech, batches, cited_frames)
    tutorial = _tutorial(source, atoms, slides)
    catalog = {
        "source": {
            k: source[k]
            for k in ("id", "title", "uri", "duration", "offset_seconds")
            if k in source
        },
        "slides": slides,
    }

    (out / "assets").mkdir()
    for frame_id, frame in frames_by_id.items():
        shutil.copyfile(frame["path"], out / cited_frames[frame_id]["image"])
    (out / "slides.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )
    with (out / "atoms.jsonl").open("w", encoding="utf-8") as stream:
        for atom in atoms:
            stream.write(json.dumps(atom, ensure_ascii=False, allow_nan=False) + "\n")
    (out / "tutorial.md").write_text(tutorial, encoding="utf-8")
