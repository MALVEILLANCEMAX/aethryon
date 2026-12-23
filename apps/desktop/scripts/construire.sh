#!/bin/bash
# Construction complète d'AETHRYON Desktop pour Windows, depuis Linux, sans rien publier :
#   1. interface : npm ci, essais vitest, vite build (dist/) ;
#   2. conteneur JETABLE rust:1-bookworm (3 Go, 4 processeurs, 2 tâches de compilation par défaut — CARGO_BUILD_JOBS —
#      car 4 tâches manquent de mémoire sur le crate « windows » ; faible priorité, AUCUNE étiquette Traefik) :
#      apt (mingw-w64), cible x86_64-pc-windows-gnu, `cargo test -p aethryon-noyau -p aethryon-archive-extension`,
#      `cargo build --release --target x86_64-pc-windows-gnu --features custom-protocol` ;
#   3. aethryon-desktop.exe, WebView2Loader.dll et SHA256SUMS. L'installateur, c'est AETHRYON Setup (setup/) ;
#   4. ESSAIS_WINE=1 : essais de l'exe sous Wine 8 (Debian), essais du cœur et de la préparation
#      du glisser natif compilés pour Windows — Wine n'est PAS Windows ;
#   5. le conteneur est supprimé (GARDER=1 pour le garder) ;
#   6. ESSAI_SMARTCUT_WINE11=1 (avec PAQUET_SMARTCUT) : AETHRYON SmartCut de bout en bout sous Wine 11 (dépôt officiel
#      de WineHQ, second conteneur JETABLE debian:bookworm-slim, aucune étiquette) : l'exemple `smartcut-essai` du noyau,
#      compilé pour Windows, installe le VRAI paquet depuis un serveur HTTPS local et lance son moteur (le Python
#      embarqué du paquet a besoin de Wine 11 : Wine 8 de Debian n'a pas ucrtbase.crealf). Wine n'est PAS Windows.
# PAQUET_SMARTCUT : dossier du paquet SmartCut publié (AETHRYON-SmartCut-*.zip et latest.json) ; les essais du noyau
# l'installent aussi (Linux, et sous Wine 8 pour l'exe des essais compilé pour Windows), sans lancer son moteur.
# Sources autorisées : registre npm, crates.io, Debian apt dans le conteneur, image rust:1-bookworm de Docker Hub ;
# pour l'étape 6, l'image debian:bookworm-slim et le dépôt apt officiel de WineHQ.
#
# Variables : TRAVAIL (cible Cargo, registre, sortie ; hors du dépôt), MANIFESTE_CEP (manifeste réel du panneau, pour
# l'essai du diagnostic sous Wine), CONTENEUR, ESSAIS_WINE, GARDER.
set -euo pipefail
ICI=$(cd "$(dirname "$0")/.." && pwd)
DEPOT=$(dirname "$ICI")
TRAVAIL=${TRAVAIL:-$DEPOT/.construction-desktop}
C=${CONTENEUR:-aethryon-desktop-construction}
etape() { echo; echo "=== $1 ($(date -u +%H:%M:%S))"; }
mkdir -p "$TRAVAIL"/{cible,registre,sortie,panneau}

# Manifeste RÉEL de l'extension CEP livrée (essai Wine du diagnostic : « Panneau AETHRYON 2.0.1 installé »).
MANIFESTE_CEP=${MANIFESTE_CEP:?MANIFESTE_CEP must point to a local build artefact}
if [ -f "$MANIFESTE_CEP" ]; then cp "$MANIFESTE_CEP" "$TRAVAIL/panneau/cep-manifest.xml"; else echo "NOTE : $MANIFESTE_CEP absent, essai Wine du panneau CEP impossible"; fi

etape "Interface : dépendances, essais, construction"
(cd "$ICI" && npm ci --no-audit --no-fund >/dev/null && npx vitest run && npm run build)

etape "Conteneur jetable"
docker rm -f "$C" >/dev/null 2>&1 || true
MONTAGE_SC=(); ENV_SC=()
if [ -n "${PAQUET_SMARTCUT:-}" ] && [ -f "$PAQUET_SMARTCUT/latest.json" ]; then
  MONTAGE_SC=(-v "$PAQUET_SMARTCUT":/paquet-smartcut:ro); ENV_SC=(-e AETHRYON_PAQUET_SMARTCUT=/paquet-smartcut)
  echo "paquet SmartCut pour les essais : $(python3 -I -c 'import json,sys; a=json.load(open(sys.argv[1])); print(a["file"], a["sha256"][:16] + "…")' "$PAQUET_SMARTCUT/latest.json")"
fi
docker run -d --name "$C" --memory 3g --memory-swap 3g --cpus 4 --cpu-shares 256 --pids-limit 4096 \
  -v "$ICI":/src -v "$(dirname "$DEPOT")/docs/api/CATALOGUE-PLATEFORMES.json":/docs/api/CATALOGUE-PLATEFORMES.json:ro \
  -v "$DEPOT/setup/src-tauri/tauri.conf.json":/setup/src-tauri/tauri.conf.json:ro \
  -v "$TRAVAIL/cible":/cible -v "$TRAVAIL/registre":/usr/local/cargo/registry \
  -v "$TRAVAIL/sortie":/sortie -v "$TRAVAIL/panneau":/panneau:ro "${MONTAGE_SC[@]}" -e CARGO_TARGET_DIR=/cible -e CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}" \
  -e CARGO_TERM_COLOR=never rust:1-bookworm sleep infinity >/dev/null
echo "étiquettes : $(docker inspect "$C" --format '{{json .Config.Labels}}')"
docker exec "$C" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends mingw-w64 >/dev/null && rustup target add x86_64-pc-windows-gnu >/dev/null 2>&1 && rustc --version'

etape "Cœur Rust : essais (Linux)"
docker exec "${ENV_SC[@]}" "$C" bash -c 'cd /src && nice -n 19 cargo test -p aethryon-noyau -p aethryon-archive-extension 2>&1 | grep -E "^test |test result|vrai paquet"'

etape "Application : construction Windows (x86_64-pc-windows-gnu)"
docker exec "$C" bash -c 'cd /src && nice -n 19 ionice -c3 cargo build --release --target x86_64-pc-windows-gnu -p aethryon-desktop --features custom-protocol 2>&1 | grep -vE "^\s+(Compiling|Downloaded|Downloading)" | tail -5'

etape "Fichiers et empreintes"
docker exec "$C" bash -c 'R=/cible/x86_64-pc-windows-gnu/release; cp "$R/aethryon-desktop.exe" "$R/WebView2Loader.dll" /sortie/ && cd /sortie && sha256sum aethryon-desktop.exe WebView2Loader.dll > SHA256SUMS && cat SHA256SUMS'

if [ "${ESSAIS_WINE:-0}" = "1" ]; then
  etape "Essais sous Wine 8 (ce n'est pas Windows)"
  docker exec "$C" bash -c 'export DEBIAN_FRONTEND=noninteractive WINEDEBUG=-all; dpkg --add-architecture i386 && apt-get update -qq && apt-get install -y -qq --no-install-recommends wine wine64 wine32:i386 python3 >/dev/null 2>&1
    rm -rf ~/.wine; timeout 300 /usr/lib/wine/wine wineboot -i >/dev/null 2>&1; /usr/lib/wine/wine winecfg -v win10 >/dev/null 2>&1
    cd /src/essais-wine && x86_64-w64-mingw32-gcc -shared -O2 -o /tmp/bcryptprimitives.dll bcryptprimitives-wine.c -ladvapi32 -Wl,--kill-at && cp /tmp/bcryptprimitives.dll ~/.wine/drive_c/windows/system32/
    # Un essai Wine raté ARRÊTE la construction.
    python3 /src/essais-wine/essai-nm.py /sortie/aethryon-desktop.exe && bash /src/essais-wine/essai-diagnostic.sh || { echo "ÉCHEC : essais Wine (messagerie native ou diagnostic)"; exit 1; }
    # Essais du cœur compilés POUR WINDOWS, exécutés sous Wine (locale UTF-8 indispensable aux noms accentués).
    cd /src && cargo test -p aethryon-noyau --target x86_64-pc-windows-gnu --no-run 2>&1 | tail -1
    T=$(ls -t /cible/x86_64-pc-windows-gnu/debug/deps/aethryon_noyau-*.exe | head -1)
    # Vrai paquet SmartCut, quand il est monté : chemin Windows de Wine (Z: = /).
    [ -d /paquet-smartcut ] && export AETHRYON_PAQUET_SMARTCUT="Z:\\paquet-smartcut"
    cd /tmp && LANG=C.UTF-8 LC_ALL=C.UTF-8 timeout 900 /usr/lib/wine/wine "$T" --test-threads=1 2>&1 | grep -E "test result|FAILED|vrai paquet"
    # Préparation du glisser natif (src-tauri/src/glisser.rs : image par WIC, source OLE, objet de données du Shell),
    # essais compilés POUR WINDOWS, exécutés sous Wine. Aucun DoDragDrop ici : ni souris, ni cible, ni Premiere.
    cd /src && cargo test -p aethryon-desktop --target x86_64-pc-windows-gnu --no-run 2>&1 | tail -1
    G=$(ls -t /cible/x86_64-pc-windows-gnu/debug/deps/aethryon_desktop-*.exe | head -1)
    mkdir -p /tmp/essai-glisser && cp "$G" /tmp/essai-glisser/essais.exe && cp /sortie/WebView2Loader.dll /tmp/essai-glisser/
    cd /tmp/essai-glisser && LANG=C.UTF-8 LC_ALL=C.UTF-8 timeout 300 /usr/lib/wine/wine essais.exe --test-threads=1 --nocapture 2>&1 | grep -E "^test |test result|FAILED|E_NOTIMPL"'
fi

if [ "${ESSAI_SMARTCUT_WINE11:-0}" = "1" ]; then
  if [ ! -f "${PAQUET_SMARTCUT:-}/latest.json" ]; then
    echo "ESSAI_SMARTCUT_WINE11 : PAQUET_SMARTCUT (dossier du ZIP et de latest.json) obligatoire" >&2; exit 1
  fi
  etape "AETHRYON SmartCut de bout en bout sous Wine 11 (ce n'est pas Windows)"
  docker exec "$C" bash -c 'cd /src && nice -n 19 ionice -c3 cargo build --release --target x86_64-pc-windows-gnu -p aethryon-noyau --features essais --example smartcut-essai 2>&1 | grep -E "^(warning|error)|Finished" | tail -3
    mkdir -p /sortie/smartcut-wine11 && cp /cible/x86_64-pc-windows-gnu/release/examples/smartcut-essai.exe /sortie/smartcut-wine11/
    x86_64-w64-mingw32-gcc -O2 /src/essais-wine/faux-premiere/ouvert.c -o /sortie/smartcut-wine11/faux-premiere-ouvert.exe'
  C11="$C-wine11"
  docker rm -f "$C11" >/dev/null 2>&1 || true
  docker run -d --name "$C11" --memory 3g --memory-swap 3g --cpus 4 --cpu-shares 256 --pids-limit 4096 \
    -v "$TRAVAIL/sortie/smartcut-wine11":/entree -v "$PAQUET_SMARTCUT":/paquet:ro -v "$ICI/essais-wine":/essais-wine:ro debian:bookworm-slim sleep infinity >/dev/null
  echo "étiquettes : $(docker inspect "$C11" --format '{{json .Config.Labels}}')"
  docker exec "$C11" bash -c 'export DEBIAN_FRONTEND=noninteractive; dpkg --add-architecture i386 && apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates wget gnupg python3 openssl procps >/dev/null 2>&1
    mkdir -pm755 /etc/apt/keyrings && wget -qO- https://dl.winehq.org/wine-builds/winehq.key | gpg --dearmor -o /etc/apt/keyrings/winehq-archive.key -
    wget -qNP /etc/apt/sources.list.d/ https://dl.winehq.org/wine-builds/debian/dists/bookworm/winehq-bookworm.sources
    apt-get update -qq && apt-get install -y -qq --install-recommends winehq-stable >/dev/null 2>&1; wine --version
    # wineboot rend la main AVANT la fin de l’initialisation du préfixe neuf : un python.exe lancé pendant ce temps se
    # bloquait parfois (enquête du 2026-11-04, bancs/wine11-enquete-*.log) ; wineserver -w attend la fin de ce travail.
    export WINEDEBUG=-all; timeout 600 wineboot -i >/dev/null 2>&1; timeout 120 winecfg -v win10 >/dev/null 2>&1; timeout 120 wineserver -w; true'
  docker exec -e FAUX_PREMIERE=/entree/faux-premiere-ouvert.exe "$C11" bash -c 'cd /tmp && python3 -I /essais-wine/essai-smartcut.py /entree/smartcut-essai.exe /paquet; c=$?; cp /essai/resultats-smartcut.json /entree/ 2>/dev/null; exit $c' \
    || echo "ESSAI SMARTCUT SOUS WINE 11 : ÉCHECS (détail : $TRAVAIL/sortie/smartcut-wine11/resultats-smartcut.json)"
  [ "${GARDER:-0}" = "1" ] || docker rm -f "$C11" >/dev/null
fi

if [ "${GARDER:-0}" != "1" ]; then
  etape "Suppression du conteneur"
  docker rm -f "$C" >/dev/null
fi
echo; echo "Fichiers construits : $TRAVAIL/sortie"; cat "$TRAVAIL/sortie/SHA256SUMS"
