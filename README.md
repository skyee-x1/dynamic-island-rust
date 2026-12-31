# Dynamic Island — Rust

A macOS-style **Dynamic Island** for Windows, built with **Rust + Tauri**.
A black pill sits at the top-center of your screen like a notch, and springs
open when you hover it.

## Features

- **Music control** — now playing (title, artist, album, app, progress),
  play/pause, next and previous. Works with Spotify, Chrome/YouTube,
  Media Player and anything else that reports to Windows media controls
  (SMTC), read natively in Rust through the `windows` crate.
- **Focus chrono** — Pomodoro-style focus timer (15 / 25 / 45 / 60 min)
  plus a count-up chrono, with a progress ring. The compact pill keeps
  showing the remaining time while you work, and the island flashes and
  chimes when focus time is done.
- **macOS shape** — transparent, borderless, always-on-top pill with a
  spring animation, liquid-glass rim light and animated waveform.
- **Tray icon** — no taskbar button; click the tray icon to show/hide,
  right-click to quit. `Esc` collapses, `M` / `F` switch Music / Focus.

## Get the app (build on GitHub)

Every push to `main` builds the Windows installer on GitHub Actions:

1. Open the **Actions** tab of this repository.
2. Open the latest **Build Windows app** run.
3. Download the **Dynamic-Island-Windows** artifact.
4. Run the `Dynamic Island_0.1.0_x64-setup.exe` installer
   (per-user install, no admin needed), or just run `dynamic-island.exe`.

Requires Windows 10/11. WebView2 is downloaded automatically by the
installer if it is missing.

## Run it yourself

```powershell
npm install
python scripts/make-icons.py   # generate icons (not committed)
npm run dev      # develop
npm run build    # build installer locally (needs Rust + VS Build Tools)
```

You can also open `src/index.html` in a browser to preview the design
with demo music — the real music control needs the Windows app.

## How it works

| Part | Tech |
| --- | --- |
| Window, tray, positioning | Rust + Tauri v2 (`src-tauri/src/lib.rs`) |
| Music info + controls | Windows SMTC via the `windows` crate |
| Pill UI, spring animation, focus chrono | HTML/CSS/JS (`src/`) |
| Windows build | GitHub Actions (`.github/workflows/build-windows.yml`) |

## Notes

- Some apps (notably Spotify) report track length/position unreliably
  through SMTC; the progress bar then stays approximate.
- Album artwork is shown as a generated gradient tile with the track
  initial — real artwork thumbnails are a planned upgrade.
