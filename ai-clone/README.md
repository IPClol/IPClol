# AI clone kit

Makes a talking clone of you from one short video, on an Apple Silicon Mac with
16 GB+ of memory (32 GB+ recommended). Based on
[this reel](https://www.instagram.com/reel/DhUIitahyvl/): the voice is Qwen3-TTS, the video is LTX 2.3.

```bash
bash setup.sh        # once; needs Homebrew and 45-55 GB free
~/ai-clone/voice/bin/python ~/ai-clone/clone.py ~/Desktop/me.mov "What the clone says." --voice-only
~/ai-clone/voice/bin/python ~/ai-clone/clone.py ~/Desktop/me.mov "What the clone says."
```

Start with `--voice-only`: it is much quicker. Use a 10-25 second clip, facing the camera,
with no music. Add `--language italian` for Italian and `--landscape` for wide video.
Long scripts become several 4-7 second clips joined together, so expect jump cuts.

Only clone yourself or people who agreed to it, and label the result as AI when you post it.

To uninstall, delete `~/ai-clone` and, in `~/.cache/huggingface/hub`, the folders for
`Qwen3-TTS-12Hz-1.7B-Base-bf16`, `whisper-large-v3-turbo` and `gemma-3-12b-it-4bit`.
