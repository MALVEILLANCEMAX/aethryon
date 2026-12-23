# AETHRYON Setup (Windows installer, beta)

One installer for **AETHRYON for Windows** and the **Premiere Pro panel**: installation, repair, automatic update and
uninstall, in one small window. Version **3.0.0-beta.1**.

Tauri 2 · Rust · React · WebView2.

## Components

```
moteur/         install / maintenance / uninstall engine behind traits (Windows implementation + fakes for tests)
src-tauri/      the "AETHRYON Setup" interface and silent and update modes (--silencieux, --mettre-a-jour)
amorce/         AETHRYON-Setup.exe: a single file that embeds the payload and starts the interface
signature-cep/  CEP (ZXP) signing scripts and format notes — the certificate and its password are NOT in the repo
charge-exemple/ example payload layout
e2e/            screenshot harness with sample states
```

## Build and test

```bash
npm ci && npm run build                        # interface
cargo test -p aethryon-setup-moteur            # engine tests (run on Linux with fake system layers)
```

Building the real installer (`scripts/construire.sh`) needs the Desktop build, the CEP extension folder and the
signing material, all passed explicitly through environment variables; nothing is downloaded or signed implicitly.

Downloads: [AETHRYON-Setup-3.0.0-beta.1.exe](https://aethryon.fr/downloads/premiere/AETHRYON-Setup-3.0.0-beta.1.exe)
([SHA256SUMS](https://aethryon.fr/downloads/premiere/SHA256SUMS)). The sources of the FFmpeg build it ships are
[published next to it](https://aethryon.fr/downloads/premiere/AETHRYON-FFmpeg-8.1.4-sources.tar). The installer is not
code-signed. History: [`CHANGELOG.md`](CHANGELOG.md).
