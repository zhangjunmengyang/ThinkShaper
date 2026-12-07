"""Translate evidence-backed references from previous windows into durable atom IDs."""

import json


TYPES = {"uses", "example_of", "qualifies", "contrasts_with"}


def signature(title, explanation, speech_ids, frame_ids):
    return (
        title,
        explanation,
        tuple(sorted(set(speech_ids))),
        tuple(sorted(set(frame_ids))),
    )


def references(index, batch):
    return [(f"b{index + 1}a{j + 1}", atom) for j, atom in enumerate(batch["atoms"])]


def validate_links(atom, prior_refs):
    links = atom.get("links", [])
    if not isinstance(links, list):
        raise ValueError("links must be an array")
    evidence = set(atom["frame_ids"] + atom["speech_ids"])
    for link in links:
        if (
            not isinstance(link, dict)
            or link.get("target") not in prior_refs
            or link.get("type") not in TYPES
        ):
            raise ValueError("Invalid prior atom reference or relation type")
        ids = link.get("evidence_ids")
        if (
            not isinstance(ids, list)
            or not ids
            or not all(isinstance(v, str) and v in evidence for v in ids)
        ):
            raise ValueError("A semantic link must cite evidence of the current atom")
        if not isinstance(link.get("reason"), str) or not link["reason"].strip():
            raise ValueError("A semantic link must explain the relationship")


def write_links(out, batches):
    file = out / "atoms.jsonl"
    atoms = [json.loads(line) for line in file.read_text(encoding="utf-8").splitlines()]
    by_signature = {}
    for atom in atoms:
        key = signature(
            atom["title"],
            atom["explanation"],
            [s["id"] for s in atom["speech"]],
            [f["frame_id"] for f in atom["frames"]],
        )
        by_signature[key] = atom
        atom["links"] = []
    lookup = {}
    for i, batch in enumerate(batches):
        for ref, raw in references(i, batch):
            current = by_signature[
                signature(
                    raw["title"],
                    raw["explanation"],
                    raw["speech_ids"],
                    raw["frame_ids"],
                )
            ]
            lookup[ref] = current["id"]
    indexed = {atom["id"]: atom for atom in atoms}
    for i, batch in enumerate(batches):
        for ref, raw in references(i, batch):
            current = indexed[lookup[ref]]
            for link in raw.get("links", []):
                target = lookup[link["target"]]
                relation = {
                    "atom_id": target,
                    "type": link["type"],
                    "reason": link["reason"],
                    "evidence_ids": link["evidence_ids"],
                }
                if target != current["id"] and relation not in current["links"]:
                    current["links"].append(relation)
    with file.open("w", encoding="utf-8") as f:
        for atom in atoms:
            f.write(json.dumps(atom, ensure_ascii=False) + "\n")
