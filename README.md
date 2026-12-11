# Fısılda (`fisilda-ama-ingilicce`)

**100% offline, cross-platform Wispr-style voice dictation — speak Turkish, write clean English.**

Fısılda runs entirely on your local machine using ONNX models inside a dedicated Node worker thread (`@huggingface/transformers` + `onnxruntime-node`). Zero cloud API keys, zero audio uploads, and zero telemetry.

---

## Download Ready-to-Run Packages

Pre-built downloads come with **Whisper Medium (`onnx-community/whisper-medium-ONNX`, `q8`) pre-bundled inside the installer** (~945 MB model weights, ~1.05 GB total download), so Turkish → English dictation works immediately offline out of the box with no extra setup.

- **Latest Downloads:** [GitHub Releases](https://github.com/Distorstar/fisilda-ama-ingilicce/releases)
  - **Linux:** `.AppImage` (portable executable) or `.deb` (Debian/Ubuntu package)
  - **Windows / macOS:** Built via GitHub Actions on release tags (`release.yml`), or locally via `npm run package:win` / `npm run package:mac`

> **Why Whisper Medium (`onnx-community/whisper-medium-ONNX`)?**
> We benchmarked Whisper Small, Whisper Medium (`q8`), Lite-Whisper Large v3, and Opus-MT TR→EN on real Turkish speech. `whisper-medium-ONNX` (`q8`) delivered accurate idiomatic Turkish-to-English speech translation while staying fast on CPU and fitting cleanly inside a single self-contained installer (<2 GiB).

---

## Core Features

1. **Speak Turkish → Write English (`TR → EN`)**
   - Speak naturally in Turkish — even mixing English developer terms (`pull request`, `backend`, `deploy`, `sprint`, `API`) — and Fısılda outputs polished **English** directly into whatever application is focused.
   - Uses Whisper's native `{ language: 'turkish', task: 'translate' }` pass locally on CPU.
2. **Same Language Mode (`TR / EN / Auto`)**
   - Switch instantly with `CommandOrControl+Shift+M` (or in the Studio top bar) to dictate cleanly in Turkish, English, or auto-detected language.
3. **Two-Stage Smart AI Cleanup**
   - **Stage 1 — Instant Smart Rules (<1 ms, default & always available):** Strips Turkish fillers (`şey`, `yani`, `ııı`, `eee`, `hani` while protecting real Turkish words like `bir şey`, `her şey`, `hiçbir şey`), strips English/translated fillers (`uh`, `um`, `you know`, parenthetical `, I mean,`), collapses word stutters, and resolves mid-sentence self-corrections (`"Tuesday, no sorry Wednesday"` → `"Wednesday"`, `"saat ikide, hayır pardon saat üçte"` → `"saat üçte"`).
   - **Stage 2 — Optional Local Qwen 2.5 Instruct Polisher:** Optionally download `Qwen2.5-0.5B-Instruct` or `Qwen2.5-1.5B-Instruct` (`q4` ONNX) inside **Local Models** for deeper multi-clause polishing with strict anti-hallucination guardrails.
4. **Wispr-Style Global Hotkey & Non-Focusable Floating HUD**
   - **Hybrid trigger (default):** Hold `Ctrl+Shift+Space` (`⌘+⇧+Space` on macOS) to push-to-talk, or quick-tap (<260 ms) to lock hands-free dictation; press `Esc` to cancel.
   - Non-focusable transparent HUD pill (`showInactive()`) shows a live 24-bar audio waveform without ever stealing focus from your editor, terminal, or chat app.
   - Automatically copies and pastes (`Ctrl+V` / `Cmd+V`) into the active field across **Windows**, **macOS**, and **Linux**.

---

## Offline ONNX Models

`onnx-community/whisper-medium-ONNX` (`q8`) is pre-bundled directly inside the app's resources directory (`resources/bundled-models`). Optional extra models download **only** if you click **Download** inside **Local Models**, and all models always load with `local_files_only: true`.

| Model | Purpose | Quantization | Approx Size |
| :--- | :--- | :--- | :--- |
| `onnx-community/whisper-medium-ONNX` *(Pre-Bundled Default)* | Best local Turkish → English & Turkish/English ASR | `q8` encoder + `q8` decoder | ~945 MB |
| `onnx-community/whisper-small` *(Optional)* | Faster lighter Whisper on lower-RAM devices | `fp32` encoder + `q8` decoder | ~485 MB |
| `onnx-community/whisper-base` *(Optional)* | Ultra-fast dictation on older laptops | `fp32` encoder + `q8` decoder | ~130 MB |
| `onnx-community/Qwen2.5-0.5B-Instruct` *(Optional)* | Stage 2 Smart Cleanup LLM | `q4` | ~750 MB |
| `onnx-community/Qwen2.5-1.5B-Instruct` *(Optional)* | Stronger multi-clause polishing | `q4` | ~1.7 GB |

---

## Development & Packaging from Source

```bash
# 1. Install dependencies
npm install

# 2. Fetch the pre-bundled Whisper Medium model & generate app icon
npm run prepare-bundle

# 3. Run in development mode
npm run dev

# 4. Typecheck, test, build, and run headless Electron smoke test
npm run typecheck
npm test
npm run build
npm run smoke-test

# 5. Build self-contained installers (includes bundled Whisper Medium)
npm run package:linux  # Outputs release/Fisilda-*.AppImage & .deb
npm run package:win    # Outputs release/Fisilda-*.exe
npm run package:mac    # Outputs release/Fisilda-*.dmg & .zip
```

---

## OS Permissions & Notes

- **macOS:** Grant **Microphone** and **Accessibility** permissions (System Settings → Privacy & Security) so Fısılda can record audio and simulate `Cmd+V` auto-paste globally. Convenience buttons are available inside **Shortcuts & System**.
- **Linux (X11):** Uses `uIOhook` for global hold/hybrid hotkeys and auto-paste; `xdotool` is used as a fallback if needed.
- **Linux (Wayland):** Global hotkeys fall back to Electron `globalShortcut` (Toggle mode). For Wayland auto-paste, install `wtype` or `ydotool` (otherwise text is copied cleanly to your clipboard ready to paste).
- **Windows:** Works out of the box with `uIOhook` global hotkeys and `Ctrl+V` / PowerShell `SendKeys` fallback.
