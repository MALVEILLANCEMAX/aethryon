#!/usr/bin/env bash
# Essais du FFmpeg réduit, sous Wine, dans le conteneur de construction
# (appelé par construire-ffmpeg.sh). Les médias d'essai sont fabriqués par le
# FFmpeg de Linux ; chaque fichier produit est relu par le ffprobe de Linux.
# Aucun accès à Internet : les essais HTTP/HTTPS utilisent un serveur local.
# Wine n'est pas Windows : voir le rapport pour ce qui reste à démontrer.
set -uo pipefail

SORTIE=/livraison/sortie
E=/travail/essais
export LC_ALL=C.UTF-8 SVT_LOG=1   # UTF-8 : sans lui, Wine abîme les accents passés en argument
export WINEPREFIX=/travail/wine WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml="
WINE=$(command -v wine64 || echo /usr/lib/wine/wine64)

rm -rf "$E"
mkdir -p "$E"
cd "$E"
REUSSIS=0
ECHECS=0

w()  { "$WINE" "$SORTIE/ffmpeg.exe" -hide_banner -nostdin -y "$@"; }
wp() { "$WINE" "$SORTIE/ffprobe.exe" -hide_banner "$@"; }
relire() { # relecture par le ffprobe de Linux
  ffprobe -v error -show_entries \
    format=duration:format_tags=title,artist:stream=codec_name,codec_type,width,height,bit_rate:stream_tags=title,artist \
    -of compact=nk=0 "$1" | sed 's/^/      /'
}
essai() { # libellé, fichier produit (ou -), commande…
  local nom="$1" fichier="$2"
  shift 2
  if "$@" >journal.log 2>&1 && { [[ "$fichier" == - ]] || [[ -s "$fichier" ]]; }; then
    echo "OK     $nom"
    REUSSIS=$((REUSSIS + 1))
    if [[ "$fichier" != - ]]; then relire "$fichier"; fi
  else
    echo "ÉCHEC  $nom"
    tail -8 journal.log | tr -d '\r' | sed 's/^/      | /'
    ECHECS=$((ECHECS + 1))
  fi
}

echo "== Importations de DLL"
for f in "$SORTIE"/*.exe "$SORTIE"/*.dll; do
  [[ -e "$f" ]] || continue
  echo "$(basename "$f") : $(x86_64-w64-mingw32-objdump -p "$f" | awk '/DLL Name:/{print $3}' | sort -f | tr '\n' ' ')"
done

echo "== Versions"
"$WINE" cmd /c exit >/dev/null 2>&1   # crée le préfixe Wine avant de lire les sorties
w -version 2>&1 | tr -d '\r' | head -3
wp -version 2>&1 | tr -d '\r' | head -1
w -L 2>&1 | tr -d '\r' | head -4
"$WINE" "$SORTIE/qjs.exe" -e 'console.log("qjs : " + (6*7))' 2>&1 | tr -d '\r'

echo "== Encodeurs listés"
w -encoders 2>/dev/null | tr -d '\r' | sed -n '/------/,$p'
echo "== Protocoles"
w -protocols 2>/dev/null | tr -d '\r' | tr '\n' ' '
echo

echo "== Fabrication des médias (FFmpeg de Linux)"
L() {
  ffmpeg -v error -nostdin -y "$@" 2>fabrication.log ||
    { echo "ÉCHEC de fabrication : $*"; tail -5 fabrication.log; ECHECS=$((ECHECS + 1)); }
}
V="-f lavfi -i testsrc=size=640x360:rate=30:duration=4"
A="-f lavfi -i sine=frequency=440:sample_rate=48000:duration=4"
L $V -c:v libx264 -pix_fmt yuv420p video.mp4
L $A -c:a aac -b:a 128k audio.m4a
L $V $A -c:v libvpx-vp9 -b:v 500k -c:a libopus video.webm
L $V -c:v libvpx -b:v 500k vp8.webm
L $V -c:v libx265 -pix_fmt yuv420p10le -x265-params log-level=error hevc.mp4
L $V -c:v libsvtav1 -preset 10 av1.mp4
L $A -c:a libvorbis vorbis.ogg
L $A -c:a flac son.flac
L $A -c:a alac alac.m4a
L $A -c:a pcm_s24le son.wav
L $V -frames:v 1 -c:v libwebp image.webp
L $V $A -c:v libx264 -pix_fmt yuv420p -c:a aac -f hls -hls_time 1 -hls_playlist_type vod flux.m3u8
L -i video.mp4 -c copy -metadata:s:v:0 rotate=90 tourne.mp4
printf '1\n00:00:00,500 --> 00:00:02,000\nBonjour\n' > sous.srt
printf ';FFMETADATA1\ntitle=Essai\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=2000\ntitle=Début\n' > chapitres.txt

echo "== Essais demandés"
essai "ffprobe JSON (Wine)" - bash -c "'$WINE' '$SORTIE/ffprobe.exe' -v error -print_format json -show_format -show_streams video.webm | python3 -I -c 'import json,sys; d=json.load(sys.stdin); print([s[\"codec_name\"] for s in d[\"streams\"]], d[\"format\"][\"duration\"])' | tee json.txt"
sed 's/^/      /' json.txt 2>/dev/null
essai "fusion sans réencodage H.264 + AAC en MP4" fusion.mp4 \
  w -i video.mp4 -i audio.m4a -map 0:v:0 -map 1:a:0 -c copy -movflags +faststart fusion.mp4
essai "MP3 192 kbit/s avec titre et auteur" son.mp3 \
  w -i fusion.mp4 -vn -c:a libmp3lame -b:a 192k -metadata "title=Été à Noël" -metadata "artist=Hibou Ébahi" son.mp3
essai "WebM VP9 + Opus lu, MP3 produit" webm.mp3 w -i video.webm -vn -c:a libmp3lame -b:a 192k webm.mp3
essai "nom de fichier accentué" "Éléphant à Noël.mp3" w -i audio.m4a -c:a libmp3lame -b:a 192k "Éléphant à Noël.mp3"

echo "== h264_mf et aac_mf (résultat sous Wine noté tel quel)"
for c in "-c:v h264_mf -an mf.mp4" "-vn -c:a aac_mf mf.m4a"; do
  # shellcheck disable=SC2086
  w -i video.webm $c >mf.log 2>&1
  echo "   $c : code de sortie $?"
  grep -viE '^ |^input|^output' mf.log | tr -d '\r' | tail -4 | sed 's/^/      | /'
done

echo "== Autres formats"
essai "décodage HEVC 10 bits" - w -i hevc.mp4 -f null -
essai "décodage AV1 (dav1d)" - w -i av1.mp4 -f null -
essai "décodage VP8" - w -i vp8.webm -f null -
essai "décodage VP9" - w -i video.webm -f null -
essai "Vorbis -> AAC" vorbis.m4a w -i vorbis.ogg -c:a aac vorbis.m4a
essai "FLAC -> Opus" flac.opus w -i son.flac -c:a libopus flac.opus
essai "ALAC -> FLAC" alac.flac w -i alac.m4a -c:a flac alac.flac
essai "WAV 24 bits -> WAV 16 bits" son16.wav w -i son.wav -c:a pcm_s16le son16.wav
essai "miniature WebP -> JPEG" mini.jpg w -i image.webp -frames:v 1 -update 1 mini.jpg
essai "miniature WebP -> PNG" mini.png w -i image.webp -frames:v 1 -update 1 mini.png
essai "pochette dans un MP3" pochette.mp3 \
  w -i son.mp3 -i mini.jpg -map 0 -map 1 -c copy -id3v2_version 3 -disposition:v attached_pic pochette.mp3
essai "pochette dans un MP4" pochette.mp4 \
  w -i fusion.mp4 -i mini.png -map 0 -map 1 -c copy -disposition:v:1 attached_pic pochette.mp4
essai "GIF avec palette" anim.gif \
  w -t 2 -i video.mp4 -vf "fps=10,scale=320:-2,split[a][b];[a]palettegen[p];[b][p]paletteuse" anim.gif
essai "GIF relu" - w -i anim.gif -f null -
essai "fusion VP9 + Opus en WebM" fusion.webm w -i video.webm -map 0 -c copy fusion.webm
essai "fusion en MKV" fusion.mkv w -i video.mp4 -i audio.m4a -c copy fusion.mkv
essai "découpe sans réencodage" coupe.mp4 w -ss 1 -t 2 -i fusion.mp4 -c copy coupe.mp4
essai "chapitres et étiquettes (ffmetadata)" chap.mp4 \
  w -i fusion.mp4 -i chapitres.txt -map 0 -map_metadata 1 -map_chapters 1 -c copy chap.mp4
essai "correction d'horodatages (setts)" setts.mp4 w -i fusion.mp4 -c copy -bsf:v setts=ts=TS-STARTPTS setts.mp4
essai "HLS local (fichiers) -> MP4" hls.mp4 w -i flux.m3u8 -c copy -bsf:a aac_adtstoasc hls.mp4
printf "file 'video.mp4'\nfile 'video.mp4'\n" > liste.txt
essai "concaténation" concat.mp4 w -f concat -safe 0 -i liste.txt -c copy concat.mp4
essai "filtres scale/crop/pad/fps/volume (vidéo redressée)" filtres.mkv \
  w -i tourne.mp4 -i audio.m4a -vf "scale=180:-2,crop=160:300,pad=200:320,fps=15" -af "volume=0.5,aresample=44100" \
    -c:v mjpeg -pix_fmt yuvj420p -c:a flac -shortest filtres.mkv

echo "== Réseau (serveurs locaux)"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost \
  -keyout cle.pem -out cert.pem 2>/dev/null
cat > serveur.py <<'EOF'
import http.server, ssl, functools, threading, sys
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
h = functools.partial(H, directory=sys.argv[1])
a = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), h)
b = http.server.ThreadingHTTPServer(("127.0.0.1", 8766), h)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain("cert.pem", "cle.pem")
b.socket = ctx.wrap_socket(b.socket, server_side=True)
threading.Thread(target=a.serve_forever, daemon=True).start()
b.serve_forever()
EOF
python3 -I serveur.py "$E" >serveur.log 2>&1 &
SERVEUR=$!
sleep 2
essai "HLS par HTTP" http.mp4 w -i http://localhost:8765/flux.m3u8 -c copy -bsf:a aac_adtstoasc http.mp4
essai "HLS par HTTPS (schannel, certificat d'essai non vérifié)" https.mp4 \
  w -tls_verify 0 -i https://localhost:8766/flux.m3u8 -c copy -bsf:a aac_adtstoasc https.mp4
kill "$SERVEUR"

echo "== Vitesse de décodage sous Wine (indicative), variante retenue et variante sans --enable-small"
L -f lavfi -i testsrc2=size=1920x1080:rate=30:duration=10 -c:v libx264 -pix_fmt yuv420p gros-h264.mp4
L -f lavfi -i testsrc2=size=1920x1080:rate=30:duration=10 -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -b:v 4M gros-vp9.webm
for v in /travail/construction/partage-petit /travail/construction/partage-vitesse; do
  [[ -x "$v/paquet/ffmpeg.exe" ]] || continue
  for f in gros-h264.mp4 gros-vp9.webm; do
    t=$( { "$WINE" "$v/paquet/ffmpeg.exe" -hide_banner -nostdin -benchmark -i "$f" -f null - 2>&1; } | tr -d '\r' | grep -o 'rtime=[0-9.]*s')
    echo "   $(basename "$v") $f : $t"
  done
done

echo "== Bilan : $REUSSIS réussis, $ECHECS échecs"
[[ $ECHECS -eq 0 ]]
