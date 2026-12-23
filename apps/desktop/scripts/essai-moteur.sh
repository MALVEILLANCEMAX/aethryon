#!/bin/bash
# Essai du moteur PC (3.0) avec les VRAIS outils (yt-dlp officiel, FFmpeg, QuickJS), sans joindre aucun site :
# essais-moteur/essai-moteur.py, dans des conteneurs JETABLES (aucune étiquette Traefik) dont le réseau est COUPÉ avant
# l'essai. Médias fabriqués, faux GitHub et site de vidéos locaux.
#   1. conteneur rust:1-bookworm : exemple `moteur-essai` du noyau (Linux, et Windows si WINE11=1) ;
#   2. Linux : yt-dlp_linux.zip, FFmpeg de Debian, et deux petits disques (vraies pannes « disque plein ») ;
#   3. WINE11=1 : yt-dlp_win.zip et les outils livrés, sous Wine 11 (dépôt officiel de WineHQ). Wine n'est PAS Windows :
#      l'encodeur H.264 de Windows (h264_mf) n'y marche pas, ces conversions sont dites « NON DÉMONTRÉ ».
# Entrées, telles que publiées (rien n'est téléchargé ici, hors des paquets Debian et Wine) :
#   YTDLP            dossier « ytdlp-<version> » : SHA2-256SUMS, yt-dlp_linux.zip, yt-dlp_win.zip
#                    (https://github.com/yt-dlp/yt-dlp/releases)
#   YTDLP_QUOTIDIEN  la même chose, du canal quotidien (https://github.com/yt-dlp/yt-dlp-nightly-builds/releases) ;
#                    facultatif : sans lui, l'essai du secours n'est pas fait
#   QJS_LINUX        qjs-linux-x86_64 (https://github.com/quickjs-ng/quickjs/releases)
#   OUTILS_WINDOWS   dossier de ffmpeg.exe, ffprobe.exe, leurs DLL et qjs.exe (WINE11=1)
# Variables : TRAVAIL (cible Cargo, registre, banc ; hors du dépôt), CONTENEUR (début des noms), GARDER=1.
# Résultats : $TRAVAIL/banc-moteur/{linux,wine}/resultats-moteur.json. Code de sortie : 0 si aucun échec.
set -euo pipefail
ICI=$(cd "$(dirname "$0")/.." && pwd)
DEPOT=$(dirname "$ICI")
TRAVAIL=${TRAVAIL:-$DEPOT/.construction-desktop}
C=${CONTENEUR:-aethryon-essai-moteur}
: "${YTDLP:?dossier ytdlp-<version>}" "${QJS_LINUX:?qjs-linux-x86_64}"
[ "${WINE11:-0}" = 1 ] && : "${OUTILS_WINDOWS:?dossier des outils Windows}"
BANC=$TRAVAIL/banc-moteur
etape() { echo; echo "=== $1 ($(date -u +%H:%M:%S))"; }
conteneur() { # nom, puis options et image
  local nom=$1; shift
  docker rm -f "$nom" >/dev/null 2>&1 || true
  docker run -d --name "$nom" --init --memory 2500m --memory-swap 2500m --cpus 4 --cpu-shares 256 --pids-limit 4096 "$@" sleep infinity >/dev/null
  echo "$nom : étiquettes $(docker inspect "$nom" --format '{{json .Config.Labels}}')"
}
finir() { [ "${GARDER:-0}" = 1 ] || docker rm -f "$C-construction" "$C-linux" "$C-wine" >/dev/null 2>&1 || true; }
trap finir EXIT
mkdir -p "$TRAVAIL"/{cible,registre}
# Utilisateur au nom difficile : espace, accent, et lettres absentes de la page de codes de Windows (celle de Wine : 1252).
NOM="Zoé Иван"
utilisateur() { docker exec "$1" bash -c 'echo "$0:x:1500:1500::/home/$0:/bin/bash" >> /etc/passwd; install -d -o 1500 -g 1500 "/home/$0"' "$NOM"; }
# Plus aucune sortie possible du conteneur : il ne garde que 127.0.0.1.
couper() { docker network disconnect bridge "$1"; echo "$1 : interfaces $(docker exec "$1" ls /sys/class/net | tr '\n' ' ')"; }
YT=(-v "$(realpath "$YTDLP")":"/publications/$(basename "$YTDLP")":ro); ENV_YT=()
if [ -n "${YTDLP_QUOTIDIEN:-}" ]; then
  YT+=(-v "$(realpath "$YTDLP_QUOTIDIEN")":"/publications/$(basename "$YTDLP_QUOTIDIEN")":ro); ENV_YT=(-e QUOTIDIENNE="/publications/$(basename "$YTDLP_QUOTIDIEN")")
fi

etape "Exemple moteur-essai"
conteneur "$C-construction" -v "$ICI":/src -v "$TRAVAIL/cible":/cible -v "$TRAVAIL/registre":/usr/local/cargo/registry \
  -e CARGO_TARGET_DIR=/cible -e CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}" -e CARGO_TERM_COLOR=never rust:1-bookworm
docker exec "$C-construction" bash -c 'cd /src && nice -n 19 cargo build -p aethryon-noyau --features essais --example moteur-essai 2>&1 | grep -E "^(warning|error)|Finished"'
if [ "${WINE11:-0}" = 1 ]; then
  docker exec "$C-construction" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends mingw-w64 >/dev/null 2>&1 && rustup target add x86_64-pc-windows-gnu >/dev/null 2>&1
    cd /src && nice -n 19 ionice -c3 cargo build --release --target x86_64-pc-windows-gnu -p aethryon-noyau --features essais --example moteur-essai 2>&1 | grep -E "^(warning|error)|Finished"'
fi
docker rm -f "$C-construction" >/dev/null

etape "Médias fabriqués, puis essai sous Linux"
conteneur "$C-linux" --add-host dzr.page.link:127.0.0.1 --tmpfs /petit/reception:size=900k,mode=1777 --tmpfs /petit/base/Local/AETHRYON/travail:size=900k,mode=1777 \
  -v "$BANC":/banc -v "$TRAVAIL/cible/debug/examples":/exemples:ro -v "$ICI/essais-moteur":/essais-moteur:ro -v "$(realpath "$QJS_LINUX")":/qjs:ro "${YT[@]}" debian:bookworm-slim
docker exec "$C-linux" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends ffmpeg python3 openssl procps >/dev/null 2>&1
  rm -rf /banc/*; install -d -o 1500 -g 1500 /banc/linux /banc/wine /banc/medias; chown -R 1500:1500 /petit/base
  mkdir -p "/Logiciels de Zoé/outils" && cd "/Logiciels de Zoé/outils" && ln -s /usr/bin/ffmpeg /usr/bin/ffprobe . && install -m 755 /qjs qjs; ffmpeg -version | head -1'
utilisateur "$C-linux"
couper "$C-linux"
docker exec -u 1500 "$C-linux" python3 -I /essais-moteur/essai-moteur.py fabriquer /banc/medias
CODE=0
docker exec -u 1500 -w /banc/linux -e HOME="/home/$NOM" -e PETITE_RECEPTION=/petit/reception -e PETIT_TRAVAIL=/petit/base "${ENV_YT[@]}" "$C-linux" \
  timeout 1200 python3 -I /essais-moteur/essai-moteur.py essayer /exemples/moteur-essai /banc/medias "/publications/$(basename "$YTDLP")" "/Logiciels de Zoé/outils" || CODE=1

if [ "${WINE11:-0}" = 1 ]; then
  etape "Essai sous Wine 11 (ce n'est pas Windows)"
  conteneur "$C-wine" --add-host dzr.page.link:127.0.0.1 -v "$BANC":/banc -v "$TRAVAIL/cible/x86_64-pc-windows-gnu/release/examples":/exemples:ro \
    -v "$ICI/essais-moteur":/essais-moteur:ro -v "$(realpath "$OUTILS_WINDOWS")":"/Logiciels de Zoé/outils":ro "${YT[@]}" debian:bookworm-slim
  docker exec "$C-wine" bash -c 'export DEBIAN_FRONTEND=noninteractive; dpkg --add-architecture i386 && apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates wget gnupg python3 openssl procps ffmpeg >/dev/null 2>&1
    mkdir -pm755 /etc/apt/keyrings && wget -qO- https://dl.winehq.org/wine-builds/winehq.key | gpg --dearmor -o /etc/apt/keyrings/winehq-archive.key -
    wget -qNP /etc/apt/sources.list.d/ https://dl.winehq.org/wine-builds/debian/dists/bookworm/winehq-bookworm.sources
    apt-get update -qq && apt-get install -y -qq --install-recommends winehq-stable >/dev/null 2>&1; wine --version'
  utilisateur "$C-wine"
  couper "$C-wine"
  # wineboot rend la main avant la fin de la préparation du préfixe : wineserver -w l'attend (voir construire.sh).
  docker exec -u 1500 -e HOME="/home/$NOM" -e WINEDEBUG=-all -e LC_ALL=C.UTF-8 "$C-wine" bash -c 'timeout 600 wineboot -i >/dev/null 2>&1; timeout 120 winecfg -v win10 >/dev/null 2>&1; timeout 120 wineserver -w; true'
  docker exec -u 1500 -w /banc/wine -e HOME="/home/$NOM" -e WINE=wine "${ENV_YT[@]}" "$C-wine" \
    timeout 1800 python3 -I /essais-moteur/essai-moteur.py essayer /exemples/moteur-essai.exe /banc/medias "/publications/$(basename "$YTDLP")" "/Logiciels de Zoé/outils" || CODE=1
fi
exit $CODE
