# AETHRYON for Windows (beta)

Paste a link: the app saves the video or the sound on your PC. No account and no quota on our side, because **the
download and the conversion run on your own computer**.

Tauri 2 · Rust core (`noyau/`) · React · version **3.0.0-beta.1** · installed by [AETHRYON Setup](../setup/README.md).

<p align="center">
  <img src="../../assets/screenshots/desktop-home.png" alt="AETHRYON for Windows: a pixel-art owl on the link field, and the history of conversions" width="720"><br>
  <sub>Home page rendered in the browser test harness with sample data</sub>
</p>

> [!WARNING]
> Beta software for Windows 10/11. The Rust core, the interface and the installer are tested on Linux and under Wine
> (unit tests, browser harness, the real yt-dlp without network access). **This version has not been validated on a real
> Windows PC yet**, and the installer is not code-signed: Windows SmartScreen shows a warning.

## Features

- **Home**: the link field, the format, the folder and the history of your conversions. Nothing else.
- **Conversions on your PC**: the official `yt-dlp` release is fetched from its GitHub page, checked against the hashes of
  the same release and tried before it is used; a reduced FFmpeg build (LGPL) and QuickJS ship with the app. The server
  is never used on its own: the history offers it when the PC cannot do it. A website can still refuse a download.
- **Media**: the files saved by AETHRYON, the folders you follow, a search on your drives and a preview.
- **Apps**: SmartCut, the Premiere Pro panel and the browser extension, one button each. The source code of SmartCut is
  not part of this repository.
- **Updates**: at start-up a small window looks for the new version, downloads it, checks its size and SHA-256, installs
  it and reopens the app. If it fails, the previous version comes back.
- **Profile**: a name, and a picture from your PC or one of eight owl portraits.
- **Settings**: folder, format, notifications, start with Windows, light or dark. The winter scene runs from 1 December
  to 6 January and can be turned off.

## Build and test

```bash
npm ci
npm test                         # interface tests (vitest)
npm run build                    # typecheck + vite build of the interface
cargo test -p aethryon-noyau -p aethryon-archive-extension    # Rust core and archive verification (Linux OK)
PLAYWRIGHT_CORE=<path> node e2e/parcours.mjs                  # user journeys in Chromium against a fake core
```

Building the Windows executable needs the Tauri prerequisites for Windows (or the cross-compilation script
`scripts/construire.sh`, which expects local build artefacts passed through environment variables).

## Layout

```
noyau/               portable Rust core (Windows parts behind a trait)
  moteur/            conversions on this PC: yt-dlp kept up to date, FFmpeg and QuickJS
  maj_desktop.rs     finds and checks the new installer
  service.rs         history, followed folders, exchanges with the Premiere Pro panel
archive-extension/   verification of the browser-extension archive (shared with Setup)
src-tauri/           Tauri application (windows, tray, commands, update driver)
src/                 React interface; src/pixel/ holds the whole drawing (icons, owl, scene, components)
e2e/                 browser harness, user journeys and screenshot scripts
essais-wine/         Windows executables under Wine
essais-moteur/       the conversion engine against the real yt-dlp, network cut, generated media
outils/              reduced FFmpeg build and the archive of its sources
```

Design notes in French: [`INDEX.md`](INDEX.md) (drive search contract), [`FLUX.md`](FLUX.md) (drag and drop and
transfers). History: [`CHANGELOG.md`](CHANGELOG.md).
