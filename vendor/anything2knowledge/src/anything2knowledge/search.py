import json
import unicodedata
from pathlib import Path


def normalized(text):
    return unicodedata.normalize("NFKC", text).casefold()


def find(bundle: Path, query: str, limit: int, neighbors: int):
    if not 1 <= limit <= 100 or not 0 <= neighbors <= 5 or not query.strip():
        raise ValueError("Supply a query, a limit of 1–100 and 0–5 neighbors")
    terms = normalized(query).split()
    with (bundle / "atoms.jsonl").open(encoding="utf-8") as f:
        atoms = [json.loads(line) for line in f if line.strip()]
    hits = []
    for i, atom in enumerate(atoms):
        title = normalized(atom["title"] + " " + " ".join(atom["keywords"]))
        body = normalized(
            atom["explanation"] + " " + " ".join(s["text"] for s in atom["speech"])
        )
        if all(t in title or t in body for t in terms):
            hits.append((sum(2 * (t in title) + (t in body) for t in terms), i))
    hits.sort(key=lambda h: (-h[0], h[1]))
    for _, i in hits[:limit]:
        yield {
            "match": atoms[i],
            "before": atoms[max(0, i - neighbors) : i],
            "after": atoms[i + 1 : i + 1 + neighbors],
        }


def _evidence_rows(source):
    transcript = source / "transcript.json" if source.is_dir() else source
    data = json.loads(transcript.read_text(encoding="utf-8"))
    source_id = data["source_id"]
    for i, segment in enumerate(data["segments"], 1):
        yield {
            "kind": "speech",
            "id": segment.get("id", f"S{i:06d}"),
            "text": segment["text"],
            "start": segment["start"],
            "end": segment["end"],
            "timing": segment.get("timing", "segment"),
            "source_id": source_id,
        }
    if not source.is_dir():
        return
    if (source / "baseline.json").is_file():
        return  # Baseline images have timestamps but no text observations.
    slides = json.loads((source / "slides.json").read_text(encoding="utf-8"))
    if slides["source"]["id"] != source_id:
        raise ValueError("Slide index and transcript refer to different videos")
    for slide in slides["slides"]:
        for visit in slide["visits"]:
            observations = [*visit["observations"], visit.get("video_observation", {})]
            words = []
            for observation in observations:
                words.extend(
                    [observation.get("title"), *observation.get("visible", [])]
                )
                words.append(observation.get("change"))
            yield {
                "kind": "visual",
                "id": visit["frame_id"],
                "text": "\n".join(dict.fromkeys(w for w in words if w)),
                "start": visit["start"],
                "end": visit["end"],
                "sample_time": visit["time"],
                "image": visit["image"],
                "source_id": source_id,
            }


def search_evidence(source: Path, query: str, limit: int):
    """Search original timed speech and recorded visual observations in source order."""
    terms = normalized(query).split()
    if not terms or not 1 <= limit <= 100:
        raise ValueError("Supply a query and a limit of 1–100")
    hits = []
    for row in _evidence_rows(source):
        body = normalized(row["text"])
        if all(t in body for t in terms):
            if row["kind"] == "visual":
                interval = str(row["sample_time"])
            else:
                interval = f"{row['start']},{row['end']}"
            row["ref"] = f"{row['source_id']}#t={interval}"
            hits.append(row)
    hits.sort(key=lambda r: (r.get("sample_time", r["start"]), r["id"]))
    return hits[:limit]
