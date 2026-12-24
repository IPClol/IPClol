"""Make a talking clone from one short video of yourself.

  ~/ai-clone/voice/bin/python ~/ai-clone/clone.py me.mov "What the clone says."

Steps: copy your voice (Qwen3-TTS), check the words with Whisper and retry if
they came out garbled, then animate a frame of your video to it (LTX 2.3).
"""
import argparse
import difflib
import math
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path.home() / "ai-clone"
VOICE = "mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16"
WHISPER = "mlx-community/whisper-large-v3-turbo"
FPS = 24
RATE = 24000


def settings(ram_gb):
    """(video model, longest clip in frames, short side, long side, extra flags)"""
    if ram_gb >= 64:
        return "ltx-2.3-mlx-q8", 161, 704, 1280, []
    if ram_gb >= 32:
        return "ltx-2.3-mlx-q8", 121, 512, 896, ["--low-ram"]
    return "ltx-2.3-mlx-q4", 97, 384, 640, ["--low-ram"]


def frames_for(seconds):
    """LTX wants 8k+1 frames; round up so no words are cut off."""
    return 8 * math.ceil((seconds * FPS - 1) / 8) + 1


def chunk(text, max_words):
    """Split a script into short clips, at sentence ends where possible."""
    out, cur = [], []
    for sentence in re.split(r"(?<=[.!?])\s+", " ".join(text.split())):
        words = sentence.split()
        if cur and len(cur) + len(words) > max_words:
            out.append(cur)
            cur = []
        while len(words) > max_words:
            out.append(words[:max_words])
            words = words[max_words:]
        cur += words
    if cur:
        out.append(cur)
    return [" ".join(c) for c in out]


def similarity(a, b):
    clean = lambda s: re.findall(r"\w+", s.lower())
    return difflib.SequenceMatcher(None, clean(a), clean(b)).ratio()


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *map(str, args)], check=True)


def write_wav(path, samples):
    import numpy as np

    pcm = (np.clip(np.asarray(samples, dtype="float32").reshape(-1), -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())
    return len(pcm) / RATE


def speak(model, text, ref_audio, ref_text, language, path, max_seconds, tries):
    """Say `text`, listen back, and keep the best attempt."""
    import mlx.core as mx
    import mlx_whisper
    import numpy as np

    best = None
    for n in range(1, tries + 1):
        mx.random.seed(n)
        parts = [np.array(r.audio, dtype="float32") for r in model.generate(
            text=text, ref_audio=str(ref_audio), ref_text=ref_text, lang_code=language)]
        attempt = path.with_name(f"{path.stem}_try{n}.wav")
        seconds = write_wav(attempt, np.concatenate(parts))
        heard = mlx_whisper.transcribe(str(attempt), path_or_hf_repo=WHISPER)["text"]
        score = similarity(text, heard)
        print(f"  try {n}: {score:.0%} match, {seconds:.1f}s, heard: {heard.strip()}")
        if seconds <= max_seconds and (best is None or score > best[0]):
            best = (score, seconds, attempt)
        if best and best[0] >= 0.95:
            break
    if best is None:
        sys.exit(f"This part is too long for one clip, use shorter sentences: {text!r}")
    return best[1], best[2]


def main():
    p = argparse.ArgumentParser(description="Make a talking clone from one short video of yourself.")
    p.add_argument("clip", type=Path, help="10-30s video of you talking, facing the camera")
    p.add_argument("script", help="what the clone says (text, or a .txt file)")
    p.add_argument("-o", "--output", type=Path, default=Path("clone.mp4"))
    p.add_argument("--language", default="auto", help="auto, english, italian, ...")
    p.add_argument("--photo-at", type=float, default=0.5, help="second of the clip to use as the picture")
    p.add_argument("--landscape", action="store_true", help="wide video instead of vertical")
    p.add_argument("--prompt", default="A person talks naturally to the camera with natural facial expressions, "
                   "blinking and small head movements. Static camera, realistic selfie video.")
    p.add_argument("--tries", type=int, default=4, help="voice attempts per sentence")
    p.add_argument("--voice-only", action="store_true", help="stop after the voice (quick test)")
    a = p.parse_args()

    if not a.clip.is_file():
        sys.exit(f"Can't find {a.clip}")
    script = Path(a.script).read_text() if a.script.endswith(".txt") else a.script
    if not script.strip():
        sys.exit("The script is empty.")

    from mlx_audio.tts.utils import load_model
    import mlx.core as mx
    import mlx_whisper

    ram = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    video_model, max_frames, short, long, extra = settings(round(ram))
    w, h = (long, short) if a.landscape else (short, long)
    work = a.output.resolve().with_suffix("")
    work = work.with_name(work.name + "_parts")
    work.mkdir(parents=True, exist_ok=True)

    print("1/3 Learning your voice")
    ref, photo = work / "ref.wav", work / "photo.png"
    ffmpeg("-i", a.clip, "-t", 25, "-vn", "-ac", 1, "-ar", RATE, ref)
    ffmpeg("-ss", a.photo_at, "-i", a.clip, "-frames:v", 1, "-vf",
           f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", photo)
    ref_text = mlx_whisper.transcribe(str(ref), path_or_hf_repo=WHISPER)["text"].strip()
    print(f"  you said: {ref_text}")

    print("2/3 Making the cloned voice")
    max_seconds = max_frames / FPS
    model = load_model(VOICE)
    parts = []
    for i, text in enumerate(chunk(script, int(max_seconds * 2))):
        seconds, voice = speak(model, text, ref, ref_text, a.language, work / f"{i:02d}.wav", max_seconds, a.tries)
        n = frames_for(seconds)
        padded = work / f"{i:02d}.wav"
        ffmpeg("-i", voice, "-af", "apad", "-t", n / FPS, padded)
        parts.append((padded, n))
    if a.voice_only:
        print(f"Voice files are in {work}")
        return
    del model  # free memory for the video model
    mx.clear_cache()

    print(f"3/3 Animating {len(parts)} clip(s) at {w}x{h}. This is the slow part.")
    videos = []
    for i, (audio, n) in enumerate(parts):
        out = work / f"{i:02d}.mp4"
        subprocess.run([str(ROOT / "ltx-2-mlx/.venv/bin/ltx-2-mlx"), "a2v", "--distilled", "--model", str(ROOT / "models" / video_model),
                        "--prompt", a.prompt, "--audio", str(audio), "--image", str(photo),
                        "-H", str(h), "-W", str(w), "-f", str(n), "--frame-rate", str(FPS),
                        "--seed", "42", *extra, "-o", str(out)], check=True)
        videos.append(out)
    listing = work / "list.txt"
    listing.write_text("".join(f"file '{v.name}'\n" for v in videos))
    ffmpeg("-f", "concat", "-safe", 0, "-i", listing, "-c:v", "libx264", "-crf", 18, "-pix_fmt", "yuv420p",
           "-c:a", "aac", a.output)
    print(f"Done: {a.output.resolve()}")


if __name__ == "__main__":
    main()
