#!/bin/bash
# Setups TÉMOINS pour essai-mise-a-jour.sh, jamais livrés : le vrai setup (interface et amorce), mais AETHRYON Desktop est
# remplacé par temoin.c, et outils\ contient de faux outils. À lancer dans le conteneur de construction, après la
# construction de l'interface du setup.
#   VERSION=3.0.0-beta.1 VERSION_MAJ=3.0.0-beta.2 construire-temoins.sh → /tmp/temoins/{1,2}/setup.exe
set -euo pipefail
ICI=$(cd "$(dirname "$0")" && pwd)
D=/tmp/temoins; rm -rf "$D"
R=/cible/x86_64-pc-windows-gnu/release
DLL=$(ls $R/build/webview2-com-sys-*/out/x64/WebView2Loader.dll | head -1)
compiler() { x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows -DVERSION="\"$1\"" -o "$2" "$ICI/temoin.c"; }
setup() {
  local d=$D/$1
  compiler "$2" "$d/aethryon-desktop.exe"
  python3 -I "$ICI/../scripts/charge.py" --sortie "$d/charge.zip" --version "$2" --zxp /zxp/fr.aethryon.premiere.zxp \
    --desktop-exe "$d/aethryon-desktop.exe" --desktop-dll "$DLL" --desktop-version "$2" --outils "$d/outils" --ui-exe $R/aethryon-setup-ui.exe --ui-dll "$DLL"
  (cd "$ICI/.." && AETHRYON_CHARGE_ZIP="$d/charge.zip" CARGO_TARGET_DIR=/cible nice -n 19 cargo build --release --target x86_64-pc-windows-gnu -p aethryon-setup 2>&1 | grep -E "^(warning|error)|Finished")
  cp $R/aethryon-setup.exe "$d/setup.exe"
}
mkdir -p $D/{1,2}/outils $D/1/outils/licences
# ffmpeg.exe est un vrai programme (temoin.c) : on doit pouvoir le remplacer, et l'arrêter pour désinstaller.
compiler outil-1 $D/1/outils/ffmpeg.exe; compiler outil-2 $D/2/outils/ffmpeg.exe
echo "faux ffprobe" | tee $D/1/outils/ffprobe.exe > $D/2/outils/ffprobe.exe
echo "faux qjs 1" > $D/1/outils/qjs.exe; echo "faux qjs 2" > $D/2/outils/qjs.exe
# La version 2 n'a plus avutil-60.dll ni licences\ ; elle a une DLL de plus.
echo "dll" > $D/1/outils/avutil-60.dll; echo "licence" > $D/1/outils/licences/FFMPEG.txt; echo "dll" > $D/2/outils/swscale-9.dll
setup 1 "$VERSION"
setup 2 "$VERSION_MAJ"
compiler verrou $D/verrou.exe
sha256sum $D/*/setup.exe
