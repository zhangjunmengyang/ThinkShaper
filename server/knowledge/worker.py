"""Process one private upload. The parent owns the work directory and its lifetime."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

from anything2knowledge import adaptive, media
from anything2knowledge.cli import main as compile_cli
from anything2knowledge.pipeline import recognize


def stamp(value):
    seconds = int(value)
    return f"{seconds // 3600:02d}:{(seconds // 60) % 60:02d}:{seconds % 60:02d}"


def ocr(image):
    helper = os.environ.get("THINKSHAPER_OCR")
    if helper and Path(helper).is_file():
        command = [helper, str(image)]
    elif shutil.which("tesseract"):
        command = ["tesseract", str(image), "stdout", "-l", os.getenv("A2K_OCR_LANG", "eng")]
    else:
        raise ValueError("请运行 npm run setup:knowledge 安装文字识别工具；Linux 需要 Tesseract。")
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout.strip()


def transcribe(path, duration, work):
    if os.getenv("A2K_ASR_URL") and os.getenv("A2K_ASR_MODEL"):
        config = SimpleNamespace(transcript=None, asr_url=os.environ["A2K_ASR_URL"],
                                 asr_model=os.environ["A2K_ASR_MODEL"], audio_chunk=90, timeout=240)
        return recognize(config, path, duration, True, work, media.fingerprint(path))
    from faster_whisper import WhisperModel
    model_path = os.environ["THINKSHAPER_WHISPER"]
    if not Path(model_path, "model.bin").is_file():
        raise ValueError("本机缺少语音模型，请运行 npm run setup:knowledge 或配置 A2K_ASR_URL 和 A2K_ASR_MODEL。")
    model = WhisperModel(model_path, device="cpu", compute_type="int8", cpu_threads=4)
    segments, _ = model.transcribe(str(path), beam_size=3)
    return [dict(start=s.start, end=s.end, text=s.text.strip(), timing="segment")
            for s in segments if s.text.strip()]


def extract(path, kind, mode, work):
    if kind == "image":
        return ocr(path)
    info = json.loads(media.run(["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe",
                                 "-format_whitelist", "mov,matroska,webm,mp3,wav,aac,flac,ogg,aiff,avi,mpeg,mpegts,asf,amr,caf,ac3",
                                 "-show_format", "-show_streams", "-of", "json", str(path)]))
    duration = float(info["format"]["duration"])
    streams = {s["codec_type"] for s in info["streams"]}
    if not 0 < duration <= 8 * 3600:
        raise ValueError("音视频时长须在 8 小时以内。")
    if kind not in streams:
        raise ValueError("媒体文件中没有对应的音轨或视频轨。")
    speech = transcribe(path, duration, work) if "audio" in streams else []
    if kind == "video" and mode == "compile":
        transcript = work / "speech.json"
        transcript.write_text(json.dumps(speech, ensure_ascii=False))
        result = work / "bundle"
        code = compile_cli(["compile", str(path), "-o", str(result), "--transcript", str(transcript),
                            "--title", os.environ["THINKSHAPER_TITLE"], "--mode", os.getenv("A2K_VISION_MODE", "images")])
        if code:
            raise ValueError("视频知识编译失败，请核对视觉模型服务。")
        rows = [json.loads(line) for line in (result / "atoms.jsonl").read_text().splitlines() if line.strip()]
        shutil.make_archive(str(work / "knowledge"), "zip", result)
        return "\n".join(f"## {row['title']}\n- [{stamp(row['start'])}] {row['explanation']}" for row in rows)
    evidence = [(s["start"], "原话", s["text"]) for s in speech]
    if kind == "video":
        frames, _ = adaptive.scan(path, duration, 4, work)
        previous = None
        for frame in frames:
            text = ocr(frame["path"])
            if text and text != previous:
                evidence.append((frame["time"], "画面文字", text.replace("\n", " ")))
            previous = text
    return "\n".join(f"- [{stamp(t)}] {source} · {text}" for t, source, text in sorted(evidence))


if __name__ == "__main__":
    work = Path.cwd()
    try:
        content = extract(work / "source", sys.argv[1], sys.argv[2], work)
        if not content.strip():
            raise ValueError("没有识别到可用内容，可补充文字或只保存原件。")
        (work / "content.md").write_text(content, encoding="utf-8")
    except (ValueError, OSError, subprocess.SubprocessError, RuntimeError, ImportError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
