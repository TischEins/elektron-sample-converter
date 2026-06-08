# Elektron Sample Converter

A desktop app for preparing audio samples for the **Elektron Model:Samples** hardware sampler. Load any audio file, edit it visually, and export it as a PCM 16-bit / 48 kHz / Mono WAV — exactly the format the device requires.

Built with Electron, React, TypeScript, and FFmpeg (bundled — no external installation needed).

---

## Features

### File Loading
- **Drag & drop** any audio file directly onto the app window
- Or use the **Open file** button / dialog
- Supported input formats: WAV, MP3, OGG, FLAC, AAC, M4A, MP4, WebM
- File metadata (codec, duration, sample rate, channels, bit depth) is shown immediately after loading

### Waveform Editor

#### Display
- Solid, filled waveform — like Audacity
- **Time ruler** above the waveform showing exact timestamps
- **Minimap** at the bottom for quick orientation in long files

#### Zoom
- **Zoom In / Zoom Out** buttons in the toolbar (up to 500× zoom for sample-accurate editing)
- **FIT** button snaps the view back so the entire file fits in the window
- Zoom level shown as a multiplier (1× = full file visible)

#### Selection
- **Click and drag** anywhere on the waveform to draw a selection region (Audacity-style)
- The selected region is highlighted with resize handles on both edges
- Drag the handles or the region itself to adjust the selection
- Start and end times are shown below the waveform as **editable time fields**

#### Editable Time Fields
- Click on the **START** or **END** time display to type an exact value
- Accepts format `M:SS.ss` (e.g. `1:23.40`) or plain seconds (e.g. `83.40`)
- Precision to 0.1 seconds (confirmed with Enter or Tab, cancelled with Escape)
- Changes update the selection region in the waveform in real time

### Playback
- **PLAY / PAUSE** — starts playback from the beginning of the selection (not from the beginning of the file)
- **STOP** — stops and resets to the selection start
- **LOOP** — loops the selected region continuously; deactivating loop stops at the selection end
- Spacebar toggles play/pause

### Editing

#### Delete Selection
- Select a region and press the **DEL** button (or the `Delete` / `Backspace` key)
- The selected region is cut out using FFmpeg; the remaining audio is joined seamlessly
- A processing overlay is shown while FFmpeg is working
- The result is a new audio file with the region removed — ready to listen to immediately

#### Undo / Redo
- **UNDO** (or `Ctrl+Z`) steps back through the edit history
- **REDO** (or `Ctrl+Y`) re-applies an undone edit
- Up to **10 steps** of history are kept
- Each history entry is a complete audio state, so undo/redo is fully reversible

### Gain
- **Gain slider** — adjusts the output volume from −24 dB to +24 dB
- The current value is shown in dB next to the slider
- **NORMALIZE** button — automatically analyzes the file with FFmpeg and suggests the optimal gain to bring the peak level to −0.1 dBFS
- **RESET** button — sets gain back to 0 dB
- Gain is applied by FFmpeg during export; the preview clips at 0 dBFS (HTML5 audio limitation)

### Export
- **Sample name** — editable text field pre-filled with the original filename (without extension)
- Output format is always: **PCM 16-bit / 48 kHz / Mono WAV**
- Only the **selected region** is exported (between START and END markers)
- Gain adjustment is applied during export

#### Export Buttons
| Button | Behavior |
|---|---|
| **↓ EXPORT** | Opens a Save dialog to choose name and folder |
| **↓ QUICK EXPORT** | Saves directly to the last used folder without a dialog |

The last used folder is remembered between sessions.

### Interface
- **Dark theme** with a custom frameless title bar
- **Language toggle** — switch between English (`EN`) and German (`DE`) in the title bar; choice is remembered
- Minimum window size: 900 × 600 px

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `Delete` / `Backspace` | Delete selected region |
| `Ctrl + Z` | Undo |
| `Ctrl + Y` | Redo |

---

## Output Format

The exported WAV file is always:

| Property | Value |
|---|---|
| Format | PCM WAV |
| Bit depth | 16-bit |
| Sample rate | 48,000 Hz |
| Channels | Mono |

This matches the requirements of the **Elektron Model:Samples** (max. 62 seconds per sample slot).

---

## Tech Stack

| Component | Library / Tool |
|---|---|
| App framework | [Electron](https://www.electronjs.org/) v28 |
| UI | [React](https://react.dev/) 18 + TypeScript |
| Build tool | [Vite](https://vitejs.dev/) 5 |
| Waveform | [WaveSurfer.js](https://wavesurfer.xyz/) v7 (RegionsPlugin, TimelinePlugin, MinimapPlugin) |
| Audio processing | [FFmpeg](https://ffmpeg.org/) (bundled via `ffmpeg-static`) |
| Audio analysis | FFprobe (bundled via `ffprobe-static`) |
| Fonts | IBM Plex Sans / IBM Plex Mono |

FFmpeg and FFprobe are bundled inside the app — no external installation required on the user's machine.

---

## Development

```bash
# Install dependencies
npm install

# Start dev server (Electron + Vite HMR)
npm run dev

# Build distributable (Windows NSIS installer)
npm run build
# → release/Elektron Sample Converter Setup.exe
```

Requires Node.js 18+.

---

## License

MIT
