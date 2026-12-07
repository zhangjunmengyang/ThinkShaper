"""Budgeted views of an evidence index. Source frames and timestamps stay addressable."""

from PIL import Image

WINDOW_SECONDS = 120


def _representatives(bundle, frames, start, end, budget):
    if len(frames) <= budget:
        return frames, {f["id"]: f["id"] for f in frames}
    try:
        import numpy as np
        from scipy.ndimage import sobel
        from scipy.spatial.distance import cdist
    except ImportError as exc:
        raise ValueError(
            "Budgeted reads require the video[baseline] dependencies"
        ) from exc

    def descriptor(frame):
        with Image.open(bundle / frame["image"]) as image:
            small = image.convert("L").resize((80, 45), Image.Resampling.BOX)
            gray = np.asarray(small, dtype=np.float32) / 255
        edge = np.minimum(1, np.hypot(sobel(gray, axis=0), sobel(gray, axis=1)))
        return np.concatenate((gray.ravel(), edge.ravel()))

    features = np.stack([descriptor(f) for f in frames])
    times = np.asarray([f["time"] for f in frames])
    boundaries = np.clip((times[:-1] + times[1:]) / 2, start, end)
    weights = np.diff(np.r_[start, boundaries, end])
    count = len(frames)
    scale = features.shape[1]
    # Cache small distance matrices. Dense windows use bounded row blocks.
    distances = cdist(features, features, "cityblock") / scale if count <= 256 else None

    def block(i, j):
        if distances is not None:
            return distances[i:j]
        return cdist(features[i:j], features, "cityblock") / scale

    best = np.full(count, np.inf)
    selected = []
    for _ in range(budget):
        costs = np.empty(count)
        for i in range(0, count, 64):
            j = min(i + 64, count)
            costs[i:j] = np.minimum(block(i, j), best) @ weights
        costs[selected] = np.inf
        chosen = int(np.argmin(costs))
        selected.append(chosen)
        best = np.minimum(best, block(chosen, chosen + 1)[0])

    selected.sort()
    reps = [frames[i] for i in selected]
    nearest = cdist(features, features[selected], "cityblock").argmin(axis=1)
    mapping = {f["id"]: reps[i]["id"] for f, i in zip(frames, nearest)}
    return reps, mapping


def reading_windows(bundle, evidence, budget):
    if budget < 1:
        raise ValueError("images-per-window must be positive")
    start, end = evidence["clip_range"]
    frames = sorted(
        evidence["frames"] + evidence["context_frames"], key=lambda f: f["time"]
    )
    events = {e["id"]: e for e in evidence["events"]}
    windows = []
    while start < end:
        stop = min(start + WINDOW_SECONDS, end)
        relevant = {
            key for key, e in events.items() if e["start"] < stop and e["end"] > start
        }
        candidates = [
            f for f in frames if start <= f["time"] < stop or f["event_id"] in relevant
        ]
        reps, mapping = _representatives(bundle, candidates, start, stop, budget)
        windows.append(
            {
                "clip_range": [start, stop],
                "read_frames": reps,
                "representative_for": mapping,
            }
        )
        start = stop
    return windows
