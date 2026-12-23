#!/usr/bin/env python3
"""Essai de bout en bout du moteur PC d'AETHRYON Desktop (3.0) avec les VRAIS outils : yt-dlp officiel, FFmpeg, QuickJS.

L'exemple `moteur-essai` (le VRAI service du Desktop, sans fenêtre) installe l'archive OFFICIELLE d'yt-dlp depuis un faux
GitHub local (HTTPS, autorité produite ici par openssl), puis convertit des médias FABRIQUÉS servis par un site local.
Rien ne sort de la machine : scripts/essai-moteur.sh coupe le réseau du conteneur avant de lancer ce fichier.
  essai-moteur.py fabriquer <médias>                         médias d'essai (FFmpeg de Debian : libx264, libvpx, libopus)
  essai-moteur.py essayer <moteur-essai> <médias> <publication d'yt-dlp> <outils>
<publication d'yt-dlp> : dossier `ytdlp-<version>` (archive et SHA2-256SUMS officiels, tels quels).
QUOTIDIENNE=<publication du canal quotidien> : essai du secours (mise à jour, puis un nouvel essai).
WINE=<programme wine> : exemple compilé pour Windows, yt-dlp_win.zip, outils Windows ; Wine n'est PAS Windows.
PETIT_TRAVAIL, PETITE_RECEPTION (Linux) : petits disques, pour de vraies pannes « disque plein ».
Résultats : resultats-moteur.json dans le dossier courant.
"""
import hashlib
import http.server
import json
import os
import pwd
import queue
import re
import shutil
import ssl
import subprocess
import sys
import threading
import time
import urllib.parse

ICI = os.getcwd()
WINE = [os.environ["WINE"]] if os.environ.get("WINE") else []
ECHECS, LIGNES, MESURES = [], [], {}


def note(ok, texte):
    LIGNES.append(("OK    " if ok else "ÉCHEC ") + texte)
    print(LIGNES[-1], flush=True)
    if not ok:
        ECHECS.append(texte)
    return ok


def reserve(texte):
    LIGNES.append("NON DÉMONTRÉ " + texte)
    print(LIGNES[-1], flush=True)


# ---- Médias fabriqués ---------------------------------------------------------------------------------------------------
MPD = """<?xml version="1.0" encoding="utf-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="PT8.0S" minBufferTime="PT2S">
 <Period>%s</Period>
</MPD>
"""
PISTE = '<AdaptationSet mimeType="%s"><Representation id="%s" codecs="%s" bandwidth="%d" %s><BaseURL>%s</BaseURL></Representation></AdaptationSet>'
P264 = [
    PISTE % ("video/mp4", "v360", "avc1.64001e", 600000, 'width="640" height="360" frameRate="25"', "p-h264-360.mp4"),
    PISTE % ("video/mp4", "v720", "avc1.64001f", 1500000, 'width="1280" height="720" frameRate="25"', "p-h264-720.mp4"),
    PISTE % ("audio/mp4", "aac", "mp4a.40.2", 128000, 'audioSamplingRate="48000"', "p-aac.m4a"),
]
PVP9 = [
    PISTE % ("video/webm", "vp9", "vp9", 900000, 'width="854" height="480" frameRate="25"', "p-vp9-480.webm"),
    PISTE % ("audio/webm", "opus", "opus", 96000, 'audioSamplingRate="48000"', "p-opus.webm"),
]


def fabriquer(d):
    os.makedirs(d, exist_ok=True)

    def ff(*a):
        subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", *a], check=True, cwd=d)

    image = lambda t, ips=25, s=8: ["-f", "lavfi", "-i", f"testsrc2=size={t}:rate={ips}:duration={s},noise=alls=12:allf=t"]
    son = lambda s=8: ["-f", "lavfi", "-i", f"sine=frequency=440:duration={s}:sample_rate=48000"]
    x264 = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "50"]
    aac, opus = ["-c:a", "aac", "-b:a", "128k", "-ac", "2"], ["-c:a", "libopus", "-b:a", "96k", "-ac", "2"]
    vp9 = ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"]
    ff(*image("1280x720"), *son(), *x264, "-b:v", "1500k", *aac, "-movflags", "+faststart", "h264aac.mp4")
    for h, t, b in ((360, "640x360", "600k"), (720, "1280x720", "1500k")):
        ff(*image(t), *x264, "-b:v", b, "-movflags", "+faststart", f"p-h264-{h}.mp4")
    ff(*son(), *aac, "-movflags", "+faststart", "p-aac.m4a")
    ff(*image("854x480"), *vp9, "-b:v", "900k", "p-vp9-480.webm")
    ff(*son(), *opus, "p-opus.webm")
    ff(*image("854x480"), *son(), *vp9, "-b:v", "900k", *opus, "vp9opus.webm")
    # Portrait de téléphone en 10 bits, plus grand que 1080p, à 90 images par seconde.
    ff(*image("1440x2560", 90, 2), *son(2), *vp9, "-pix_fmt", "yuv420p10le", "-profile:v", "2", "-b:v", "6M", *opus, "portrait10.webm")
    ff("-i", "h264aac.mp4", "-map", "0:v", "-c", "copy", "-movflags", "+faststart", "muette.mp4")
    ff("-i", "h264aac.mp4", "-c", "copy", "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod", "-hls_segment_filename", "hls%d.ts", "vod.m3u8")
    # Un direct : la même liste, sans fin annoncée.
    liste = open(os.path.join(d, "vod.m3u8")).read().replace("#EXT-X-ENDLIST\n", "").replace("#EXT-X-PLAYLIST-TYPE:VOD\n", "")
    open(os.path.join(d, "direct.m3u8"), "w").write(liste)
    ff(*image("1280x720", 1, 1), "-frames:v", "1", "vignette.webp")
    ff(*image("1280x720", 1, 1), "-frames:v", "1", "-update", "1", "photo.jpg")
    open(os.path.join(d, "pistes264.mpd"), "w").write(MPD % "".join(P264))
    open(os.path.join(d, "pistes264-vp9.mpd"), "w").write(MPD % "".join(P264 + PVP9))
    open(os.path.join(d, "pistesvp9.mpd"), "w").write(MPD % "".join(PVP9))
    print("médias fabriqués :", ", ".join(sorted(os.listdir(d))))


if sys.argv[1] == "fabriquer":
    fabriquer(sys.argv[2])
    sys.exit(0)

EXE, MEDIAS, PUBLICATION, OUTILS = sys.argv[2:6]
ARCHIVE = "yt-dlp_win.zip" if WINE else "yt-dlp_linux.zip"
PUBLICATIONS = {"stable": PUBLICATION, "nightly": os.environ.get("QUOTIDIENNE", PUBLICATION)}
VERSION, QUOTIDIENNE = (os.path.basename(p.rstrip("/")).replace("ytdlp-", "") for p in PUBLICATIONS.values())
TITRE = "Été à la mer : « vagues » & co ?"

# ---- Faux GitHub (HTTPS) et site de vidéos (HTTP) ---------------------------------------------------------------------
TYPES = {"mp4": "video/mp4", "webm": "video/webm", "mpd": "application/dash+xml", "m4a": "audio/mp4", "jpg": "image/jpeg", "webp": "image/webp", "m3u8": "application/vnd.apple.mpegurl", "ts": "video/mp2t"}
VUES = []  # (site, chemin, début demandé)


class Gestion(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    site = "site"

    def log_message(self, *a):
        pass

    def do_HEAD(self):
        self.do_GET()

    def envoyer(self, code, corps=b"", typ="text/plain", **entetes):
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(corps)))
        for k, v in entetes.items():
            self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(corps)

    def fichier(self, chemin, debit=0):
        if not os.path.isfile(chemin):
            return self.envoyer(404, b"absent")
        n = os.path.getsize(chemin)
        a, z, code = 0, n - 1, 200
        m = re.match(r"bytes=(\d+)-(\d*)$", self.headers.get("Range") or "")
        if m:
            a, z, code = int(m[1]), min(int(m[2] or n - 1), n - 1), 206
        VUES.append((self.site, self.path, a))
        if a > z:
            return self.envoyer(416)
        self.send_response(code)
        self.send_header("Content-Type", TYPES.get(chemin.rsplit(".", 1)[-1], "application/octet-stream"))
        self.send_header("Content-Length", str(z - a + 1))
        self.send_header("Accept-Ranges", "bytes")
        if m:
            self.send_header("Content-Range", f"bytes {a}-{z}/{n}")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(chemin, "rb") as f:
            f.seek(a)
            reste = z - a + 1
            while reste:
                b = f.read(min(16384, reste))
                reste -= len(b)
                try:
                    self.wfile.write(b)
                except OSError:
                    return
                if debit:
                    time.sleep(len(b) / debit)

    def do_GET(self):
        u = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        base = "http://" + self.headers["Host"]
        if u.path.startswith("/m/"):
            # Débit dans le chemin (« /m/300000/x.mpd ») : les pistes d'un manifeste en héritent.
            p = u.path.split("/")[2:]
            return self.fichier(os.path.join(MEDIAS, p[-1]), int(p[0]) if len(p) > 1 else 0)
        VUES.append((self.site, self.path, 0))
        if u.path.startswith("/v/"):
            debit = q["debit"] + "/" if "debit" in q else ""
            ld = {"@context": "https://schema.org", "@type": "VideoObject", "name": q.get("titre", TITRE), "description": "essai", "uploadDate": "2026-12-01", "duration": "PT8S",
                  "contentUrl": f"{base}/m/{debit}{q['media']}", "author": {"@type": "Person", "name": "Zoé Dupré"}}
            if "nue" not in q:
                ld["thumbnailUrl"] = [base + "/m/vignette.webp"]
            return self.page(f'<script type="application/ld+json">{json.dumps(ld)}</script>')
        if u.path == "/deux":
            return self.page(f'<video src="{base}/m/h264aac.mp4"></video><video src="{base}/m/muette.mp4"></video>')
        if u.path == "/rien":
            return self.page("<p>Une page sans vidéo.</p>")
        if u.path == "/redirige":
            return self.envoyer(302, Location=f"http://dzr.page.link:{self.server.server_address[1]}/v/refusee?media=h264aac.mp4")
        if u.path == "/capricieux" and sum(x[1] == "/capricieux" for x in VUES) > 1:
            return self.page(f'<video src="{base}/m/h264aac.mp4"></video>')
        if u.path in ("/403", "/429", "/503", "/capricieux"):
            return self.envoyer(int(u.path[1:]) if u.path[1:].isdigit() else 403, b"non")
        self.envoyer(404, b"absent")

    def page(self, corps):
        self.envoyer(200, f"<!doctype html><html><head><title>Page d'essai</title></head><body>{corps}</body></html>".encode(), "text/html; charset=utf-8")


class GitHub(Gestion):
    """Mêmes adresses et mêmes redirections que GitHub ; fichiers de la vraie publication."""
    site = "github"

    def do_GET(self):
        base = f"https://127.0.0.1:{self.server.server_address[1]}"
        m = re.fullmatch(r"/(stable|nightly)/releases/(?:(latest)|download/([\d.]+)/([\w.-]+))", self.path)
        if m and m[2]:
            VUES.append((self.site, self.path, 0))
            return self.envoyer(302, Location=f"{base}/{m[1]}/releases/tag/{VERSION if m[1] == 'stable' else QUOTIDIENNE}")
        if m and m[3] in (VERSION, QUOTIDIENNE):
            VUES.append((self.site, self.path, 0))
            return self.envoyer(302, Location=f"{base}/depot/{m[1]}/{m[4]}?jeton=1")
        if self.path.startswith("/depot/"):
            _, _, canal, nom = urllib.parse.urlsplit(self.path).path.split("/")
            return self.fichier(os.path.join(PUBLICATIONS[canal], nom), 12_000_000)
        self.envoyer(404, b"absent")


class Serveur(http.server.ThreadingHTTPServer):
    def handle_error(self, *a):
        pass  # connexion coupée par le client


def servir(gestion, contexte=None):
    s = Serveur(("127.0.0.1", 0), gestion)
    s.daemon_threads = True
    if contexte:
        s.socket = contexte.wrap_socket(s.socket, server_side=True)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


def certificats():
    o = lambda *a: subprocess.run(["openssl", *a], check=True, capture_output=True, cwd=ICI)
    o("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=AETHRYON essai moteur",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign")
    o("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "srv.key", "-out", "srv.csr", "-subj", "/CN=127.0.0.1")
    with open(os.path.join(ICI, "ext.cnf"), "w") as f:
        f.write("subjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n")
    o("x509", "-req", "-in", "srv.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", "srv.pem", "-days", "2", "-extfile", "ext.cnf")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(os.path.join(ICI, "srv.pem"), os.path.join(ICI, "srv.key"))
    return ctx


PORT_GITHUB = servir(GitHub, certificats())
PORT = servir(Gestion)
SITE = f"http://127.0.0.1:{PORT}"


def page(media, titre=TITRE, **k):
    return f"{SITE}/v/essai?" + urllib.parse.urlencode({"media": media, "titre": titre, **k})


# ---- Le Desktop, sans fenêtre -----------------------------------------------------------------------------------------
def chemin(p):
    """Chemin vu par le programme essayé (Wine : Z: = /)."""
    return "Z:" + p.replace("/", "\\") if WINE else p


def reel(p):
    """Chemin vu d'ici."""
    if not WINE:
        return p
    lecteur, reste = p[:2].upper(), p[2:].replace("\\", "/")
    return reste if lecteur == "Z:" else os.path.join(PREFIXE, "drive_c") + reste


ENV = dict(os.environ, WINEDEBUG="-all", LANG="C.UTF-8", LC_ALL="C.UTF-8", AETHRYON_ESSAI_MOTEUR_BASE=f"https://127.0.0.1:{PORT_GITHUB}/", AETHRYON_ESSAI_MOTEUR_CA=chemin(os.path.join(ICI, "ca.pem")), AETHRYON_OUTILS=chemin(OUTILS))
PREFIXE = os.environ.get("WINEPREFIX", os.path.expanduser("~/.wine"))
if WINE:
    RACINE = os.path.join(PREFIXE, "drive_c/users", pwd.getpwuid(os.getuid()).pw_name, "AppData/Local/AETHRYON")
else:
    ENV["AETHRYON_BASE"] = os.path.expanduser("~/profil")
    RACINE = os.path.expanduser("~/profil/Local/AETHRYON")
RECEPTION = os.path.join(ICI, "Vidéos reçues")


class Desktop:
    def __init__(self, reception=RECEPTION, base=None):
        os.makedirs(reception, exist_ok=True)
        env = dict(ENV, **({"AETHRYON_BASE": base} if base else {}))
        self.etats, self.suivis, self.retours, self.pilotables = [], {}, queue.Queue(), set()
        self.p = subprocess.Popen([*WINE, EXE, chemin(reception)], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.path.join(ICI, "erreurs-moteur-essai.txt"), "ab"), start_new_session=True)
        threading.Thread(target=self.lire, daemon=True).start()

    def lire(self):
        for l in self.p.stdout:
            v = json.loads(l.decode("utf-8"))
            if "moteur" in v:
                self.etats.append((time.time(), v["moteur"]))
            elif "transferts" in v:
                self.pilotables = set(v["transferts"]["transfertsPilotables"])
                for t in v["transferts"]["transferts"]:
                    s = self.suivis.setdefault(t["id"], [])
                    if not s or s[-1][1] != t:
                        s.append((time.time(), t))
            else:
                self.retours.put(v["retour"])

    def dire(self, commande, delai=60, **k):
        self.p.stdin.write((json.dumps({"commande": commande, **k}) + "\n").encode())
        self.p.stdin.flush()
        return self.retours.get(timeout=delai)

    def convertir(self, ident, url, format="mp4"):
        return self.dire("convertir", id=ident, url=url, format=format)

    def dernier(self, ident):
        s = self.suivis.get(ident)
        return s[-1][1] if s else {}

    def attendre(self, ident, condition=lambda t: t["etat"] in ("pret", "erreur"), delai=120):
        fin = time.time() + delai
        while time.time() < fin:
            t = self.dernier(ident)
            if t and condition(t):
                return t
            if self.p.poll() is not None:
                break
            time.sleep(0.05)
        return self.dernier(ident)

    def faire(self, ident, url, format="mp4", delai=120):
        t0 = time.time()
        r = self.convertir(ident, url, format)
        if "code" in r and "id" not in r:
            return {"etat": "refus", **r}
        t = self.attendre(ident, delai=delai)
        MESURES[ident] = round(time.time() - t0, 1)
        return t

    def attendre_moteur(self, etat="pret", delai=300):
        fin = time.time() + delai
        while time.time() < fin and not (self.etats and self.etats[-1][1]["etat"] == etat and not self.etats[-1][1]["etape"]):
            time.sleep(0.05)
        return self.etats[-1][1] if self.etats else {}

    def arreter(self):
        try:
            self.p.stdin.write(b'{"commande":"arret"}\n')
            self.p.stdin.close()
            self.p.wait(timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            self.p.kill()


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def sonde(p):
    v = json.loads(subprocess.run(["ffprobe", "-v", "error", "-of", "json", "-show_format", "-show_streams", p], capture_output=True, text=True).stdout or "{}")
    s = {x["codec_type"]: x for x in reversed(v.get("streams", [])) if not x.get("disposition", {}).get("attached_pic")}
    return v.get("format", {}), s.get("video", {}), s.get("audio", {})


def flux(p, quoi):
    """Empreinte des paquets d'une piste : égale si et seulement si la piste a été copiée."""
    return subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-map", f"0:{quoi}", "-c", "copy", "-f", "streamhash", "-hash", "sha256", "-"], capture_output=True, text=True).stdout.strip()


def decodable(p):
    r = subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", p, "-f", "null", "-"], capture_output=True, text=True)
    return r.returncode == 0 and not r.stderr.strip()


def actif():
    return json.load(open(os.path.join(RACINE, "moteur/yt-dlp/actif.json"), encoding="utf-8"))


def executable(version):
    return os.path.join(RACINE, "moteur/yt-dlp", version, "yt-dlp.exe" if WINE else "yt-dlp_linux")


def travail(racine=RACINE):
    d = os.path.join(racine, "travail")
    return os.listdir(d) if os.path.isdir(d) else []


def enfants():
    l = subprocess.run(["ps", "-eo", "pid,stat,args"], capture_output=True, text=True).stdout.splitlines()
    return [x for x in l if re.search(r"yt-dlp|ffmpeg|ffprobe|qjs", x) and "essai-moteur" not in x and " Z" not in x[:16] and "ps -eo" not in x]


def sans_enfant(delai=8):
    fin = time.time() + delai
    while enfants() and time.time() < fin:
        time.sleep(0.1)
    return not enfants()


def etapes(d, ident):
    r = []
    for _, t in d.suivis.get(ident, []):
        e = t["etat"] + (" (pause)" if t.get("pause") else "")
        if not r or r[-1] != e:
            r.append(e)
    return " → ".join(r)


def resume(t):
    return f"{t.get('etat')} {t.get('code') or ''} « {t.get('erreur') or t.get('message') or os.path.basename((t.get('chemin') or '').replace(chr(92), '/'))} »"


# ---- Déroulé ----------------------------------------------------------------------------------------------------------
systeme = subprocess.run([*WINE, "--version"], capture_output=True, text=True).stdout.strip() if WINE else "Linux"
print(f"{systeme} ; yt-dlp {VERSION} ({ARCHIVE}) ; site {SITE} ; GitHub local https://127.0.0.1:{PORT_GITHUB}/", flush=True)
MESURES["systeme"] = systeme
SOURCE = os.path.join(MEDIAS, "h264aac.mp4")
d = Desktop()

# 1. Installation, avec une conversion demandée avant la fin.
r = d.convertir("avant", page("h264aac.mp4", "Demandée avant l'installation"))
note(r.get("etat") == "attente" and r.get("moteur") == "pc" and r.get("progression") is None and r.get("creeLe"), "conversion demandée avant la fin de l'installation : acceptée, en attente")
e = d.attendre_moteur()
suite = []
for _, x in d.etats:
    k = f"{x['etat']}/{x['etape']}"
    if not suite or suite[-1] != k:
        suite.append(k)
recus = [x["fait"] for _, x in d.etats if x["etape"] == "telechargement"]
taille = os.path.getsize(os.path.join(PUBLICATION, ARCHIVE))
note(suite[-5:] == ["installation/recherche", "installation/telechargement", "installation/verification", "installation/essai", "pret/None"], f"installation : {' → '.join(suite)}")
note(len(recus) > 3 and recus == sorted(recus) and recus[-1] == taille, f"octets réels : {recus[-1] if recus else 0} reçus sur {taille}, en {len(recus)} avis")
v = e.get("versions") or {}
note(v.get("ytdlp") == VERSION and v.get("ffmpeg") and v.get("quickjs"), f"versions : {v}")
note(e.get("verifieLe") is not None and e.get("message") is None, f"vérifié le {e.get('verifieLe')}")
t = d.attendre("avant")
note(t.get("etat") == "pret" and sha(reel(t["chemin"])) == sha(SOURCE), f"conversion en attente, faite une fois le moteur prêt : {resume(t)}")

# 2. MP4 déjà bon : posé tel quel.
t = d.faire("tel-quel", page("h264aac.mp4"))
f = reel(t.get("chemin") or "")
note(t.get("etat") == "pret" and sha(f) == sha(SOURCE), f"H.264 + AAC en un fichier : posé tel quel, octet pour octet ({etapes(d, 'tel-quel')}, {MESURES.get('tel-quel')} s)")
note(t.get("titre") == TITRE and os.path.basename(f) == "Été à la mer « vagues » & co.mp4", f"nom du fichier : « {os.path.basename(f)} »")
note(t.get("duree") == 8.0 and t.get("taille") == os.path.getsize(f) and t.get("recus") == t.get("total") == os.path.getsize(f) and t.get("progression") == 1.0, f"durée {t.get('duree')} s, taille {t.get('taille')}, reçus {t.get('recus')} sur {t.get('total')}")
mini = os.path.join(RACINE, "transferts", "tel-quel.jpg")
note(t.get("miniature") == "tel-quel.jpg" and os.path.isfile(mini) and sonde(mini)[1].get("width") == 480, f"miniature : {t.get('miniature')}, {sonde(mini)[1].get('width')} × {sonde(mini)[1].get('height')}")
note(t.get("lien") == page("h264aac.mp4") and t.get("moteur") == "pc" and t.get("plateforme") is None, f"lien gardé pour « Réessayer », moteur {t.get('moteur')}, plateforme {t.get('plateforme')}")

# 3. Nom déjà pris.
avant = sha(f)
t = d.faire("nom-pris", page("h264aac.mp4"))
note(os.path.basename(reel(t.get("chemin") or "")) == "Été à la mer « vagues » & co (2).mp4" and sha(f) == avant, f"nom déjà pris : « {os.path.basename(reel(t.get('chemin') or ''))} », premier fichier intact")

# 4. Pistes séparées : fusion sans réencodage, H.264 choisi même quand VP9 existe, meilleure définition.
t = d.faire("fusion", page("pistes264-vp9.mpd", "Pistes séparées"))
f = reel(t.get("chemin") or "")
_, i, s = sonde(f)
note(t.get("etat") == "pret" and (i.get("codec_name"), i.get("height"), s.get("codec_name")) == ("h264", 720, "aac"), f"pistes séparées : {i.get('codec_name')} {i.get('width')} × {i.get('height')} + {s.get('codec_name')} ({etapes(d, 'fusion')}, {MESURES.get('fusion')} s) {resume(t)}")
note(flux(f, "v") == flux(os.path.join(MEDIAS, "p-h264-720.mp4"), "v") and flux(f, "a") == flux(os.path.join(MEDIAS, "p-aac.m4a"), "a"), "fusion par copie : pistes identiques aux originales")
total = os.path.getsize(os.path.join(MEDIAS, "p-h264-720.mp4")) + os.path.getsize(os.path.join(MEDIAS, "p-aac.m4a"))
note(t.get("recus") == total, f"octets reçus : {t.get('recus')} sur {total} servis")

# 5. HLS : fragments, fusionnés puis remis en MP4.
t = d.faire("hls", page("vod.m3u8", "Fragments HLS"))
f = reel(t.get("chemin") or "")
fo, i, s = sonde(f)
note(t.get("etat") == "pret" and "mp4" in fo.get("format_name", "") and (i.get("codec_name"), s.get("codec_name")) == ("h264", "aac") and decodable(f), f"HLS : {fo.get('format_name', '')[:7]} {i.get('codec_name')} + {s.get('codec_name')}, lisible jusqu'au bout {resume(t)}")

# 6. VP9 + Opus, remis en H.264 + AAC.
for ident, media, attendu in (("vp9", "pistesvp9.mpd", (854, 480)), ("vp9-un-fichier", "vp9opus.webm", (854, 480)), ("portrait", "portrait10.webm", (1080, 1920))):
    t = d.faire(ident, page(media, f"À réencoder {ident}"), delai=400)
    f = reel(t.get("chemin") or "")
    if WINE and t.get("etat") == "erreur":
        reserve(f"{media} remis en H.264 par h264_mf sous Wine : {resume(t)}")
        continue
    fo, i, s = sonde(f)
    ips = eval(i.get("avg_frame_rate", "0/1").replace("/0", "/1"))
    ok = t.get("etat") == "pret" and (i.get("codec_name"), i.get("pix_fmt"), s.get("codec_name"), i.get("width"), i.get("height")) == ("h264", "yuv420p", "aac", *attendu) and ips <= 60.01 and decodable(f)
    note(ok, f"{media} → {i.get('codec_name')} {i.get('pix_fmt')} {i.get('width')} × {i.get('height')} à {ips:.0f} i/s + {s.get('codec_name')}, {float(fo.get('duration', 0)):.2f} s, {int(fo.get('bit_rate', 0)) // 1000} kbit/s ({etapes(d, ident)}, {MESURES.get(ident)} s) {resume(t)}")
    p = [x["progression"] for _, x in d.suivis[ident] if x["etat"] == "conversion" and x.get("progression") is not None]
    if ident == "portrait":
        note(len(p) >= 2 and p == sorted(p) and 0 <= p[0] <= p[-1] <= 1, f"progression réelle de la conversion : {[round(x, 2) for x in p][:12]}")

# 7. MP3.
for ident, media in (("mp3", "h264aac.mp4"), ("mp3-pistes", "pistes264-vp9.mpd"), ("mp3-son", "p-aac.m4a")):
    t = d.faire(ident, page(media, "Ma chanson : l'été"), "mp3")
    f = reel(t.get("chemin") or "")
    fo, _, s = sonde(f)
    tags = {k.lower(): v for k, v in fo.get("tags", {}).items()}
    note(t.get("etat") == "pret" and s.get("codec_name") == "mp3" and s.get("bit_rate") == "192000" and abs(float(fo.get("duration", 0)) - 8) < 0.2 and tags.get("title") == "Ma chanson : l'été" and tags.get("artist") == "Zoé Dupré" and decodable(f),
         f"MP3 depuis {media} : {s.get('codec_name')} {s.get('bit_rate')} bit/s, titre « {tags.get('title')} », auteur « {tags.get('artist')} » ({MESURES.get(ident)} s) {resume(t)}")

# 8. Sans miniature du site : une image de la vidéo.
t = d.faire("sans-vignette", page("h264aac.mp4", "Sans vignette", nue=1))
note(t.get("miniature") == "sans-vignette.jpg" and os.path.isfile(os.path.join(RACINE, "transferts", "sans-vignette.jpg")), f"miniature tirée de la vidéo quand le site n'en donne pas : {t.get('miniature')}")

# 9. Pause, reprise (sans tout redemander), et progression réelle.
t = d.convertir("pause", page("h264aac.mp4", "Mise en pause", debit=400000))
t = d.attendre("pause", lambda t: (t.get("recus") or 0) > 500000, 60)
r = d.dire("piloter", id="pause", action="pause")
t = d.attendre("pause", lambda t: t.get("pause"), 10)
note(r == {"Ok": None} and t.get("pause") is True and t["etat"] == "telechargement" and "pause" in d.pilotables and sans_enfant(), f"pause : {t.get('recus')} octets gardés, plus aucun programme en marche")
n = len(VUES)
time.sleep(1.5)
note(len(VUES) == n and d.dernier("pause").get("pause") is True, "en pause : plus aucune requête")
d.dire("piloter", id="pause", action="reprendre")
t = d.attendre("pause", delai=60)
debuts = [x[2] for x in VUES[n:] if "h264aac.mp4" in x[1] and x[1].startswith("/m/")]
note(t.get("etat") == "pret" and sha(reel(t["chemin"])) == sha(SOURCE), f"reprise : fichier identique à l'original ({etapes(d, 'pause')}) {resume(t)}")
note(bool(debuts) and max(debuts) > 400000, f"reprise par plage, à partir de l'octet {max(debuts) if debuts else 0}")
suivi = [x for _, x in d.suivis["pause"] if x["etat"] == "telechargement" and x.get("recus")]
vit = [x["vitesse"] for x in suivi if x.get("vitesse")]
note([x["recus"] for x in suivi] == sorted(x["recus"] for x in suivi) and all(x["total"] == os.path.getsize(SOURCE) for x in suivi if x.get("total")), f"reçus croissants, total exact, {len(suivi)} avis")
note(bool(vit) and 200000 < sorted(vit)[len(vit) // 2] < 700000, f"débit mesuré : {sorted(vit)[len(vit) // 2] if vit else 0} o/s pour 400 000 servis")

# 10. Annulation : tout s'arrête, rien ne reste.
avant = sorted(os.listdir(RECEPTION))
for ident, media, format, quand in (("annulee", page("h264aac.mp4", "Annulée", debit=200000), "mp4", lambda t: (t.get("recus") or 0) > 100000), ("annulee-conversion", page("portrait10.webm", "Annulée 2"), "mp4", lambda t: t["etat"] == "conversion")):
    d.convertir(ident, media, format)
    t = d.attendre(ident, quand, 90)
    if WINE and t.get("etat") == "erreur":
        reserve(f"annulation pendant une conversion h264_mf : {resume(t)}")
        continue
    t0 = time.time()
    d.dire("piloter", id=ident, action="annuler")
    t = d.attendre(ident, delai=30)
    note(t.get("etat") == "erreur" and t.get("code") == "annule" and t.get("erreur") == "Annulé à ta demande." and sans_enfant(), f"annulée pendant « {etapes(d, ident).split(' → ')[-2]} » en {time.time() - t0:.1f} s, aucun programme encore en marche")
note(not travail() and sorted(os.listdir(RECEPTION)) == avant and not d.pilotables, "après annulation : dossier de travail vide, rien dans le dossier de réception")

# 11. Deux à la fois.
n = len(VUES)
for k in range(3):
    d.convertir(f"file-{k}", page("h264aac.mp4", f"En file {k}", debit=600000))
time.sleep(2.5)
actifs = [k for k in range(3) if d.dernier(f"file-{k}").get("etat") == "telechargement"]
note(actifs == [0, 1] and d.dernier("file-2").get("etat") == "attente", f"trois demandes : {len(actifs)} en marche, la troisième attend")
note(all(d.attendre(f"file-{k}", delai=90).get("etat") == "pret" for k in range(3)), "les trois finissent")

# 12. Secours : la version stable échoue, celle du canal quotidien la remplace, et la conversion recommence une fois.
if QUOTIDIENNE != VERSION:
    t = d.faire("secours-version", SITE + "/capricieux", delai=300)
    a = actif()
    note(t.get("etat") == "pret" and (a["version"], a["precedente"]) == (QUOTIDIENNE, VERSION) and os.path.isfile(executable(VERSION)), f"échec avec {VERSION} : {a['version']} installée ({a['precedente']} gardée), nouvel essai réussi ({MESURES.get('secours-version')} s) {resume(t)}")
    n = len(VUES)
    t = d.faire("secours-une-fois", SITE + "/403")
    note(t.get("code") == "robot" and [x[1] for x in VUES[n:]] == ["/403"], "échec suivant : ni nouvelle recherche, ni nouvel essai")

# 13. Refus et erreurs, avec les vrais messages d'yt-dlp.
MESURES["messages"] = {}
sans_port = f"http://127.0.0.1:9/v"
for ident, url, format, code in (
    ("mort", SITE + "/plus-la", "mp4", "introuvable"), ("sans-video", SITE + "/rien", "mp4", ("introuvable", "lien_refuse")), ("photo", SITE + "/m/photo.jpg", "mp4", "introuvable"), ("e403", SITE + "/403", "mp4", "robot"),
    ("e429", SITE + "/429", "mp4", "robot"), ("e503", SITE + "/503", "mp4", "reseau"), ("eteint", sans_port, "mp4", "reseau"), ("direct", page("direct.m3u8", "En direct"), "mp4", "direct"), ("muette-mp3", page("muette.mp4", "Muette"), "mp3", "introuvable"),
    ("son-mp4", page("p-aac.m4a", "Que du son"), "mp4", "introuvable"), ("redirigee", SITE + "/redirige", "mp4", "lien_refuse"), ("refusee", "https://music.youtube.com/watch?v=abc", "mp4", "lien_refuse"), ("locale", "http://192.168.1.1/film", "mp4", "lien_refuse"),
    ("ftp", "ftp://exemple.org/film.mp4", "mp4", "lien_refuse"), ("option", "--exec=calc", "mp4", "lien_refuse"),
):
    n = len(VUES)
    t = d.faire(ident, url, format, delai=150)
    MESURES["messages"][ident] = t.get("erreur") or t.get("message")
    note(t.get("etat") in ("erreur", "refus") and t.get("code") in (code if isinstance(code, tuple) else (code,)) and not t.get("chemin"), f"{ident} : {resume(t)} ({MESURES.get(ident, 0)} s)")
    if ident in ("refusee", "locale"):
        note(len(VUES) == n and t["etat"] == "refus", f"{ident} : refusée avant toute requête")
    if ident in ("redirigee", "direct"):
        # yt-dlp ouvre le média une fois pour en connaître le type ; une réception l'ouvrirait de nouveau.
        medias = [x[1] for x in VUES[n:] if re.search(r"/m/.*\.(mp4|ts)$", x[1])]
        note(len(medias) == (ident == "redirigee"), f"{ident} : arrêtée par le filtre d'yt-dlp, média non reçu ({len(medias)} ouverture)")
t = d.faire("muette", page("muette.mp4", "Muette"))
note(t.get("etat") == "pret" and not sonde(reel(t.get("chemin") or ""))[2], f"vidéo sans son : MP4 sans piste son {resume(t)}")
t = d.faire("deux", SITE + "/deux")
note(t.get("etat") == "pret" and "plusieurs vidéos" in (t.get("avis") or ""), f"page à plusieurs vidéos : la première, et un avis « {t.get('avis')} »")
note(not travail(), "dossier de travail vide")

# 14. Moteur : réparation d'une version abîmée, sans rien relancer d'inutile.
n = len(VUES)
d.dire("installer")
e = d.attendre_moteur()
note(e["etat"] == "pret" and [x[1] for x in VUES[n:]] == ["/stable/releases/latest"], "« Mettre à jour » à jour : une seule question à GitHub, rien de téléchargé")
open(executable(actif()["version"]), "wb").write(b"abime")
d.dire("installer")
time.sleep(0.5)
e = d.attendre_moteur()
exe = executable(actif()["version"])
note(e["etat"] == "pret" and os.path.getsize(exe) > 1_000_000 and e["versions"]["ytdlp"] == VERSION, f"yt-dlp abîmé : « Réparer » remet {e['versions']['ytdlp']}")
for v in os.listdir(os.path.join(RACINE, "moteur/yt-dlp")):
    if os.path.isfile(executable(v)):
        os.remove(executable(v))
t = d.faire("apres-antivirus", page("h264aac.mp4", "Après l'antivirus"))
note(t.get("etat") == "pret" and os.path.isfile(exe), f"yt-dlp supprimé (antivirus) : réinstallé pendant la conversion, qui finit ({MESURES.get('apres-antivirus')} s) {resume(t)}")

# 15. Historique.
r = d.dire("rapport")
print("     ", next(l for l in r.splitlines() if l.startswith("Moteur PC")))
note(d.dire("retirer", id="tel-quel") == {"Ok": None} and not os.path.exists(mini) and os.path.isfile(os.path.join(RECEPTION, "Été à la mer « vagues » & co.mp4")), "historique : conversion retirée avec sa miniature, fichier gardé")
fichiers = sorted(os.listdir(RECEPTION))
n = d.dire("effacer")
note(n > 15 and not d.dire("transferts")["transferts"] and not [x for x in os.listdir(os.path.join(RACINE, "transferts"))] and sorted(os.listdir(RECEPTION)) == fichiers, f"historique vidé ({n} conversions), {len(fichiers)} fichiers gardés")
note(not [x for x in fichiers if x.endswith((".part", ".tmp", ".ytdl"))], "aucun fichier temporaire dans le dossier de réception")

# YouTube demande de résoudre un défi en JavaScript. Sans YouTube, la preuve s'arrête au solveur d'yt-dlp, chargé et appelé
# dans QuickJS depuis le dossier temporaire donné à yt-dlp : le nom d'utilisateur porte des lettres absentes de la page de
# codes de Windows, que QuickJS ne sait pas ouvrir.
lib, coeur = (open(os.path.join(os.path.dirname(exe), "_internal/yt_dlp_ejs/yt/solver", n), encoding="utf-8").read() for n in ("lib.min.js", "core.min.js"))
r = d.dire("javascript", script=lib + "\nfunction require(n) { return (lib?.lib ?? lib)[n]; }\n" + coeur + """
try { jsc.default({ type: "player", player: "var a = 1;", requests: [{ type: "n", challenges: ["abc"] }] }); } catch (e) { console.log("solveur :", typeof jsc.default, e); }""")
note("solveur : function unexpected structure" in r, f"QuickJS exécute le solveur d'yt-dlp, lu dans le dossier temporaire de « {os.path.basename(os.path.expanduser('~'))} » : {r[:160]}")
reserve("vraie page YouTube (défi JavaScript, blocages) : aucune requête vers YouTube pendant cet essai")

# 16. Arrêt brutal pendant une réception, puis redémarrage.
d.convertir("coupee", page("h264aac.mp4", "Coupée", debit=150000))
d.attendre("coupee", lambda t: (t.get("recus") or 0) > 100000, 60)
if WINE:
    subprocess.run([*WINE, "taskkill", "/f", "/im", os.path.basename(EXE)], env=ENV, capture_output=True)
    note(sans_enfant(15), "Desktop tué : le Job Object arrête yt-dlp aussi")
else:
    d.p.kill()
    subprocess.run(["pkill", "-9", "-f", "yt-dlp_linux"])
d.p.wait(timeout=30)
restes = travail()
d = Desktop()
d.attendre_moteur(delai=120)
t = next(x for x in d.dire("transferts")["transferts"] if x["id"] == "coupee")
note(bool(restes) and not travail() and t["etat"] == "erreur" and t["code"] == "annule" and "relance-la" in t["erreur"], f"arrêt brutal : au redémarrage, dossier de travail effacé et {resume(t)}")
note(t.get("lien") is not None, "« Réessayer » reste possible : le lien est gardé")

# 17. Dossier de réception refusé, puis disques pleins (Linux : vrais petits disques).
if not WINE:
    d.arreter()
    ferme = os.path.join(ICI, "Fermé")
    os.makedirs(ferme, exist_ok=True)
    os.chmod(ferme, 0o555)
    d = Desktop(ferme)
    d.attendre_moteur()
    t = d.faire("secours", page("h264aac.mp4", "Au secours"))
    note(t.get("etat") == "pret" and "/AETHRYON/" in t["chemin"] and bool(t.get("avis")), f"dossier refusé : enregistré dans « {os.path.dirname(t.get('chemin') or '')} », avis « {t.get('avis')} »")
    d.arreter()
    if os.environ.get("PETITE_RECEPTION"):
        d = Desktop(os.environ["PETITE_RECEPTION"])
        d.attendre_moteur()
        t = d.faire("reception-pleine", page("h264aac.mp4", "Trop grande"))
        note(t.get("code") == "espace" and not os.listdir(os.environ["PETITE_RECEPTION"]) and not travail(), f"disque de réception plein : {resume(t)}, rien d'incomplet")
        d.arreter()
    if os.environ.get("PETIT_TRAVAIL"):
        base = os.environ["PETIT_TRAVAIL"]
        d = Desktop(base=base)
        d.attendre_moteur()
        t = d.faire("travail-plein", page("h264aac.mp4", "Trop grande aussi"))
        note(t.get("code") == "espace" and not travail(os.path.join(base, "Local/AETHRYON")), f"disque de travail plein : {resume(t)}")
d.arreter()
note(sans_enfant(), "rien ne survit à la fermeture")
note(sum(v[1] == "/nightly/releases/latest" for v in VUES) == 1, "canal quotidien : interrogé une seule fois, après un échec")

# 18. QuickJS vu par yt-dlp.
qjs = os.path.join(OUTILS, "qjs.exe" if WINE else "qjs")
r = subprocess.run([*WINE, exe, "-v", "--ignore-config", "--no-plugin-dirs", "--no-js-runtimes", "--js-runtimes", "quickjs:" + chemin(qjs), "--ffmpeg-location", chemin(OUTILS), "--simulate", "--", page("h264aac.mp4")], env=ENV, capture_output=True, cwd=ICI)
debug = [l for l in (r.stdout + r.stderr).decode("utf-8", "replace").splitlines() if re.search(r"JS runtimes|exe versions|Optional libraries|yt-dlp version|Python", l)]
print("\n".join("      " + l for l in debug))
MESURES["ytdlp_v"] = debug
note(any("JS runtimes" in l and "quickjs" in l for l in debug), "yt-dlp -v annonce QuickJS")
note(any("exe versions" in l and "ffmpeg" in l and "ffprobe" in l for l in debug), "yt-dlp -v annonce FFmpeg et FFprobe")

json.dump({"lignes": LIGNES, "echecs": ECHECS, "mesures": MESURES}, open(os.path.join(ICI, "resultats-moteur.json"), "w"), ensure_ascii=False, indent=1)
RESERVES = sum(l.startswith("NON DÉMONTRÉ") for l in LIGNES)
print(f"\nVÉRIFICATIONS : {len(LIGNES) - RESERVES}, ÉCHECS : {len(ECHECS)}, NON DÉMONTRÉ : {RESERVES}")
sys.exit(1 if ECHECS else 0)
