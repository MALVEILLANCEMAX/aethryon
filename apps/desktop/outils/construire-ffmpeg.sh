#!/usr/bin/env bash
# =============================================================================
#  FFmpeg réduit (LGPL 2.1+) pour Windows x86_64, compilé depuis Linux (mingw-w64)
#
#  Usage (sur l'hôte, avec Docker) :   ./construire-ffmpeg.sh
#  Le script crée le conteneur jetable « v3-ffmpeg », installe les outils,
#  télécharge et vérifie les sources, compile, essaie sous Wine, puis supprime
#  le conteneur. La compilation se fait sous verrou (flock) et à basse priorité.
#
#  Variables facultatives :
#    TRAVAIL=/chemin     dossier de travail (défaut : .construction-ffmpeg, à côté de l'application)
#    GARDER=1            ne pas supprimer le conteneur à la fin
#
#  Publication (LGPL) : sources-ffmpeg.sh réunit les archives et ce script en une archive, servie par le site.
#
#  Remarque : les paquets Debian (compilateur, nasm, Wine…) ne sont pas figés ;
#  les sources compilées, elles, le sont (version + SHA-256).
# =============================================================================
set -euo pipefail

# --- Sources figées ----------------------------------------------------------
V_FFMPEG=8.1.4   # archive vérifiée aussi par signature PGP (clé FCF986EA15E6E293A5644F10B4322F04D67658D8)
V_DAV1D=1.5.5
V_LAME=3.100
V_OPUS=1.5.2
V_ZLIB=1.4
V_QJS=0.18.0

U_FFMPEG="https://ffmpeg.org/releases/ffmpeg-$V_FFMPEG.tar.xz"
U_DAV1D="https://downloads.videolan.org/pub/videolan/dav1d/$V_DAV1D/dav1d-$V_DAV1D.tar.xz"
U_LAME="https://downloads.sourceforge.net/project/lame/lame/$V_LAME/lame-$V_LAME.tar.gz"
U_OPUS="https://downloads.xiph.org/releases/opus/opus-$V_OPUS.tar.gz"
U_ZLIB="https://github.com/madler/zlib/releases/download/v$V_ZLIB/zlib-$V_ZLIB.tar.xz"
U_QJS="https://github.com/quickjs-ng/quickjs/releases/download/v$V_QJS/qjs-windows-x86_64.exe"
U_QJS_LIC="https://raw.githubusercontent.com/quickjs-ng/quickjs/v$V_QJS/LICENSE"

empreintes() {
cat <<'EOF'
8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac  ffmpeg-8.1.4.tar.xz
ca96b1d0ba3f01f55de7231d775892b64994ba061aaeeaaa4f662a390b3abf9e  dav1d-1.5.5.tar.xz
ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e  lame-3.100.tar.gz
65c1d2f78b9f2fb20082c38cbe47c951ad5839345876e46941612ee87f9a7ce1  opus-1.5.2.tar.gz
4f11c512053d7bab8d9e9b89bde3575add3e4c50a383b42ef6cb837035fc5a7c  zlib-1.4.tar.xz
ff03398d74ea6e6bd3a8e58058f7003225abcac229d7d57775b7aaae812a49c7  qjs-windows-x86_64.exe
96f73f9d2a16c21a36b418f06073be26e7d6d5e7c1bc99756b21a4f2c74ef171  LICENSE-quickjs-ng
EOF
}

IMAGE=debian:bookworm-slim
CONTENEUR=v3-ffmpeg
CIBLE=x86_64-w64-mingw32
TACHES=4

# =============================================================================
#  Côté hôte
# =============================================================================
if [[ "${1:-}" != "--interne" ]]; then
  ICI="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
  TRAVAIL="${TRAVAIL:-$(cd "$(dirname "$0")/.." && pwd)/.construction-ffmpeg}"
  mkdir -p "$TRAVAIL" "$ICI/sortie"
  if docker inspect "$CONTENEUR" >/dev/null 2>&1; then
    echo "Le conteneur $CONTENEUR existe déjà : supprime-le d'abord." >&2
    exit 1
  fi
  docker run -d --name "$CONTENEUR" --memory 2500m --memory-swap 2500m --cpus 4 --cpu-shares 256 \
    -v "$TRAVAIL:/travail" -v "$ICI:/livraison" "$IMAGE" sleep infinity >/dev/null
  if [[ "${GARDER:-0}" != 1 ]]; then
    trap 'docker rm -f "$CONTENEUR" >/dev/null 2>&1 || true' EXIT
  fi
  appel() { docker exec "$CONTENEUR" nice -n 19 bash /livraison/construire-ffmpeg.sh --interne "$@"; }
  appel paquets
  appel sources
  flock /tmp/aethryon-v3-construction.lock docker exec "$CONTENEUR" nice -n 19 \
    bash /livraison/construire-ffmpeg.sh --interne construire
  appel assembler
  appel essais
  echo "Terminé : $ICI/sortie"
  exit 0
fi

# =============================================================================
#  Côté conteneur
# =============================================================================
ETAPE="$2"
S=/travail/sources
B=/travail/construction
P=/travail/prefixe
SORTIE=/livraison/sortie
export PKG_CONFIG_LIBDIR="$P/lib/pkgconfig"
export PKG_CONFIG_PATH=
export SOURCE_DATE_EPOCH=1767225600

etape_paquets() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends \
    ca-certificates curl xz-utils make gcc libc6-dev pkg-config nasm meson ninja-build \
    gcc-mingw-w64-x86-64 binutils-mingw-w64-x86-64 mingw-w64-x86-64-dev file \
    wine wine64 ffmpeg python3 openssl >/dev/null
}

etape_sources() {
  mkdir -p "$S"
  cd "$S"
  local u f
  for u in "$U_FFMPEG" "$U_DAV1D" "$U_LAME" "$U_OPUS" "$U_ZLIB" "$U_QJS"; do
    f="${u##*/}"
    [[ -f "$f" ]] || { curl -sSfL --retry 3 -o "$f.part" "$u" && mv "$f.part" "$f"; }
  done
  [[ -f LICENSE-quickjs-ng ]] || curl -sSfL --retry 3 -o LICENSE-quickjs-ng "$U_QJS_LIC"
  empreintes | sha256sum -c -
}

deplier() { # archive, dossier attendu
  rm -rf "${B:?}/$2"
  tar -C "$B" -xf "$S/$1"
}

construire_dependances() {
  [[ -f "$P/.complet" ]] && return 0
  rm -rf "$P"
  mkdir -p "$P/lib/pkgconfig" "$B"
  local CF="-O2 -ffunction-sections -fdata-sections -D_FORTIFY_SOURCE=0"

  # zlib (PNG)
  deplier "zlib-$V_ZLIB.tar.xz" "zlib-$V_ZLIB"
  ( cd "$B/zlib-$V_ZLIB"
    CHOST=$CIBLE CC=$CIBLE-gcc AR=$CIBLE-ar RANLIB=$CIBLE-ranlib CFLAGS="$CF" \
      make -f win32/Makefile.gcc -j$TACHES PREFIX=$CIBLE- LOC="$CF" libz.a >/dev/null
    install -D -m644 libz.a "$P/lib/libz.a"
    install -D -m644 zlib.h "$P/include/zlib.h"
    install -D -m644 zconf.h "$P/include/zconf.h" )

  # LAME (encodeur MP3, LGPL)
  deplier "lame-$V_LAME.tar.gz" "lame-$V_LAME"
  ( cd "$B/lame-$V_LAME"
    CFLAGS="$CF" ./configure --host=$CIBLE --prefix="$P" --disable-shared --enable-static \
      --disable-frontend --disable-decoder >/dev/null
    make -j$TACHES >/dev/null
    make install >/dev/null )

  # Opus (BSD)
  deplier "opus-$V_OPUS.tar.gz" "opus-$V_OPUS"
  ( cd "$B/opus-$V_OPUS"
    CFLAGS="$CF" ./configure --host=$CIBLE --prefix="$P" --disable-shared --enable-static \
      --disable-doc --disable-extra-programs --disable-stack-protector >/dev/null
    make -j$TACHES >/dev/null
    make install >/dev/null )

  # dav1d (décodeur AV1, BSD)
  deplier "dav1d-$V_DAV1D.tar.xz" "dav1d-$V_DAV1D"
  cat > "$B/croise.meson" <<EOF
[binaries]
c = '$CIBLE-gcc'
ar = '$CIBLE-ar'
strip = '$CIBLE-strip'
windres = '$CIBLE-windres'
nasm = 'nasm'
[host_machine]
system = 'windows'
cpu_family = 'x86_64'
cpu = 'x86_64'
endian = 'little'
EOF
  ( cd "$B/dav1d-$V_DAV1D"
    meson setup sortie-meson --cross-file "$B/croise.meson" --prefix="$P" --libdir=lib \
      --default-library=static --buildtype=release -Denable_tools=false -Denable_tests=false \
      -Dc_args="-ffunction-sections -fdata-sections" >/dev/null
    ninja -C sortie-meson -j$TACHES >/dev/null
    ninja -C sortie-meson install >/dev/null )
  touch "$P/.complet"
}

# Liste des composants : tout est désactivé, puis on active le strict nécessaire.
composants() {
  local PROTOCOLES=file,pipe,http,https,httpproxy,tls,tcp,crypto,data,hls,concat
  # ffmetadata (lecture) : yt-dlp s'en sert pour écrire les chapitres.
  local DEMUX=mov,matroska,aac,mp3,ogg,wav,flac,hls,mpegts,concat,image2,image_webp_pipe,image_png_pipe,image_jpeg_pipe,gif,srt,webvtt,ffmetadata
  local MUX=mp4,mov,ipod,mp3,matroska,webm,wav,ogg,opus,adts,flac,gif,image2,mjpeg,null,ffmetadata
  local DECODEURS=aac,mp3,mp3float,opus,vorbis,flac,alac,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_f32le,pcm_u8,pcm_alaw,pcm_mulaw,h264,hevc,vp8,vp9,libdav1d,png,mjpeg,webp,gif,webvtt,subrip,srt
  # wrapped_avframe : nécessaire à la sortie « -f null ».
  local ENCODEURS=h264_mf,aac_mf,aac,libmp3lame,pcm_s16le,flac,png,mjpeg,gif,libopus,wrapped_avframe
  # transpose, hflip, vflip : redressement automatique des vidéos de téléphone au réencodage.
  local FILTRES=scale,format,fps,trim,atrim,setpts,asetpts,aresample,aformat,anull,null,crop,pad,volume,palettegen,paletteuse,split,asplit,concat,amix,transpose,hflip,vflip
  local ANALYSEURS=aac,aac_latm,h264,hevc,vp8,vp9,av1,opus,vorbis,flac,mpegaudio,png,mjpeg,webp,gif
  # setts : utilisé par yt-dlp pour corriger les horodatages.
  local BSF=aac_adtstoasc,h264_mp4toannexb,hevc_mp4toannexb,extract_extradata,vp9_superframe,vp9_superframe_split,av1_frame_merge,av1_frame_split,null,setts
  printf '%s\n' \
    --disable-everything \
    --enable-protocol=$PROTOCOLES \
    --enable-demuxer=$DEMUX \
    --enable-muxer=$MUX \
    --enable-decoder=$DECODEURS \
    --enable-encoder=$ENCODEURS \
    --enable-filter=$FILTRES \
    --enable-parser=$ANALYSEURS \
    --enable-bsf=$BSF
}

construire_variante() { # nom, partage|statique, petit|vitesse
  local nom="$1" lien="$2" mode="$3"
  local d="$B/$nom"
  rm -rf "$d"
  mkdir -p "$d"
  tar -C "$d" --strip-components=1 -xf "$S/ffmpeg-$V_FFMPEG.tar.xz"

  local -a opts=(
    --prefix=/ffmpeg
    --arch=x86_64 --target-os=mingw32 --enable-cross-compile --cross-prefix=$CIBLE-
    --pkg-config=pkg-config --pkg-config-flags=--static
    --disable-autodetect --disable-doc --disable-debug --disable-ffplay --disable-avdevice
    --disable-pthreads --enable-w32threads
    --enable-schannel --enable-mediafoundation --enable-zlib
    # mfenc.c (FFmpeg 8.1) ne se compile pas sans D3D11VA ; d3d11.dll est chargée à la demande.
    --enable-d3d11va
    --enable-libmp3lame --enable-libopus --enable-libdav1d
    "--extra-cflags=-I$P/include -ffunction-sections -fdata-sections"
  )
  if [[ "$lien" == partage ]]; then
    opts+=(--enable-shared --disable-static
           "--extra-ldflags=-L$P/lib -static-libgcc -Wl,--gc-sections")
  else
    opts+=(--enable-static --disable-shared
           "--extra-ldflags=-L$P/lib -static -Wl,--gc-sections")
  fi
  [[ "$mode" == petit ]] && opts+=(--enable-small)
  local -a comp
  mapfile -t comp < <(composants)

  ( cd "$d"
    ./configure "${opts[@]}" "${comp[@]}" > configure.log || { tail -40 ffbuild/config.log; exit 1; }
    make -j$TACHES >make.log 2>&1 || { grep -m20 -B3 -A10 -E 'error|Error' make.log; exit 1; }
    make install DESTDIR="$d/inst" >install.log 2>&1 )
  { echo "./configure \\"; printf '  %q \\\n' "${opts[@]}" "${comp[@]}"; echo; } > "$d/ligne-configure.txt"

  rm -rf "$d/paquet"
  mkdir -p "$d/paquet"
  cp "$d"/inst/ffmpeg/bin/*.exe "$d/paquet/"
  if [[ "$lien" == partage ]]; then cp "$d"/inst/ffmpeg/bin/*.dll "$d/paquet/"; fi
  $CIBLE-strip --strip-unneeded "$d"/paquet/*
  echo "== Variante $nom : $(du -cb "$d"/paquet/* | tail -1 | cut -f1) octets"
}

etape_construire() {
  construire_dependances
  construire_variante partage-petit partage petit
  construire_variante statique-petit statique petit
  # Variante de comparaison (sans --enable-small) : mesure du coût en vitesse.
  construire_variante partage-vitesse partage vitesse
}

poids() { du -cb "$B/$1"/paquet/* | tail -1 | cut -f1; }

etape_assembler() {
  local choix=partage-petit
  (( $(poids statique-petit) < $(poids partage-petit) )) && choix=statique-petit
  echo "Variante retenue : $choix"
  echo "$choix" > "$B/choix.txt"
  rm -rf "$SORTIE"
  mkdir -p "$SORTIE"
  cp "$B/$choix"/paquet/* "$SORTIE/"
  cp "$S/qjs-windows-x86_64.exe" "$SORTIE/qjs.exe"

  local src="$B/$choix"
  {
    cat <<EOF
FFmpeg réduit pour AETHRYON Desktop — licences et provenance
============================================================

FFmpeg est distribué ici sous licence LGPL version 2.1 ou ultérieure.
Aucun composant GPL ni « nonfree » (ni --enable-gpl, ni --enable-nonfree).
FFmpeg est une marque de Fabrice Bellard ; ce logiciel n'est pas affilié au projet FFmpeg.
Sources non modifiées. Les archives sources ci-dessous et le script de construction
(construire-ffmpeg.sh) sont publiés ensemble, comme le demande la LGPL :
https://aethryon.fr/downloads/premiere/AETHRYON-FFmpeg-$V_FFMPEG-sources.tar

Versions, sources et empreintes SHA-256
---------------------------------------
FFmpeg $V_FFMPEG       (LGPL 2.1+)   $U_FFMPEG
dav1d $V_DAV1D        (BSD 2 clauses, lié statiquement)   $U_DAV1D
LAME $V_LAME         (LGPL 2+, lié statiquement)   $U_LAME
libopus $V_OPUS      (BSD 3 clauses, lié statiquement)   $U_OPUS
zlib $V_ZLIB            (licence zlib, lié statiquement)   $U_ZLIB
QuickJS-ng $V_QJS   (MIT, binaire officiel qjs.exe)   $U_QJS

EOF
    empreintes
    echo
    echo "Compilateur : $($CIBLE-gcc --version | head -1) ; $(nasm --version)"
    echo
    echo "Ligne de configuration exacte (préfixe des dépendances : $P)"
    echo "---------------------------------------------------------------"
    cat "$src/ligne-configure.txt"
    local t f
    for t in \
      "FFmpeg — LICENSE.md|$src/LICENSE.md" \
      "FFmpeg — GNU LGPL 2.1|$src/COPYING.LGPLv2.1" \
      "LAME — COPYING (GNU Library GPL 2)|$B/lame-$V_LAME/COPYING" \
      "LAME — LICENSE|$B/lame-$V_LAME/LICENSE" \
      "libopus|$B/opus-$V_OPUS/COPYING" \
      "dav1d|$B/dav1d-$V_DAV1D/COPYING" \
      "zlib|$B/zlib-$V_ZLIB/LICENSE" \
      "QuickJS-ng|$S/LICENSE-quickjs-ng" \
      "Bibliothèque d'exécution MinGW-w64|/usr/share/doc/mingw-w64-common/copyright" \
      "libgcc (GPL 3 avec exception de bibliothèque d'exécution GCC)|/usr/share/doc/gcc-mingw-w64-base/copyright"; do
      f="${t#*|}"
      printf '\n\n=============================================================\n%s\n=============================================================\n\n' "${t%%|*}"
      cat "$f"
    done
  } > "$SORTIE/LICENCES.txt"

  ( cd "$SORTIE" && sha256sum -- *.exe $(ls *.dll 2>/dev/null) LICENCES.txt > SHA256SUMS )
}

etape_essais() {
  bash /livraison/essais-ffmpeg.sh
}

"etape_$ETAPE"
