#!/usr/bin/env python3
"""Essai de bout en bout d'AETHRYON SmartCut sous Wine 11 (AETHRYON Desktop 1.5.0) — Wine n'est PAS Windows.

L'exemple `smartcut-essai.exe` (le VRAI module `aethryon_noyau::smartcut`, compilé pour Windows, avec la vraie
plateforme Windows et le vrai lanceur) installe le VRAI paquet publié depuis un serveur HTTPS LOCAL (autorité produite
ici par openssl, 127.0.0.1) dans le profil Wine, puis :
  1. état absent, annonce lue (la version de latest.json) ;
  2. installation : téléchargement en flux (octets réels), chaque fichier de l'archive contre SHA256SUMS (nombres lus
     dans l'archive : 1 387 pour la 0.2.0), bascule, essai du moteur
     (le vrai python.exe du paquet : 2 passages de parole attendus) ;
  3. état « à jour », vérification complète (SHA-256 de chaque fichier posé), aucune nouvelle requête de l'archive ;
  4. Premiere Pro « ouvert » (faux « Adobe Premiere Pro.exe » qui dort) : réparation et désinstallation refusées,
     rien ne change ;
  5. un fichier du moteur supprimé : « incomplet », puis « Réparer » ;
  6. coupure simulée en pleine bascule (arrêt brutal, point « moteur-pose ») : « incomplet », reprise, version
     précédente remise (marqueur), puis réparation ;
  7. désinstallation (cache et journal gardés), puis désinstallation avec suppression des données.
Usage : essai-smartcut.py <smartcut-essai.exe> <dossier du paquet (ZIP + latest.json)> ; FAUX_PREMIERE=<exe>.
Résultats : /essai/resultats-smartcut.json.
"""
import functools
import hashlib
import http.server
import json
import os
import shutil
import ssl
import subprocess
import sys
import threading
import time
import zipfile

EXE, PAQUET = sys.argv[1], sys.argv[2]
FAUX_PREMIERE = os.environ.get("FAUX_PREMIERE")
WINE = os.environ.get("WINE", "wine")
ESSAI = "/essai"
os.makedirs(ESSAI, exist_ok=True)
ECHECS, LIGNES, MESURES = [], [], {}


def note(ok, texte):
    LIGNES.append(("OK  " if ok else "ÉCHEC") + " " + texte)
    print(LIGNES[-1], flush=True)
    if not ok:
        ECHECS.append(texte)


# ---- Serveur HTTPS local ----------------------------------------------------------------------------------------
def certificats():
    o = lambda *a: subprocess.run(["openssl", *a], check=True, capture_output=True, cwd=ESSAI)
    o("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=AETHRYON essai SmartCut",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign")
    o("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "srv.key", "-out", "srv.csr", "-subj", "/CN=127.0.0.1")
    with open(os.path.join(ESSAI, "ext.cnf"), "w") as f:
        f.write("subjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n")
    o("x509", "-req", "-in", "srv.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", "srv.pem", "-days", "2", "-extfile", "ext.cnf")


REQUETES = []


class Gestion(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        REQUETES.append(self.path)


def serveur():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Gestion, directory=PAQUET))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(os.path.join(ESSAI, "srv.pem"), os.path.join(ESSAI, "srv.key"))
    srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]


# ---- Wine ---------------------------------------------------------------------------------------------------------
certificats()
PORT = serveur()
ENV = dict(os.environ, WINEDEBUG="-all", LANG="C.UTF-8", LC_ALL="C.UTF-8", AETHRYON_ESSAI_SMARTCUT_BASE=f"https://127.0.0.1:{PORT}/",
           AETHRYON_ESSAI_SMARTCUT_CA="Z:" + os.path.join(ESSAI, "ca.pem").replace("/", "\\"))
PROFIL = subprocess.run([WINE, "cmd", "/c", "echo %USERPROFILE%"], env=ENV, capture_output=True, text=True).stdout.strip()
UTILISATEUR = PROFIL.split("\\")[-1] or "root"
PREFIXE = os.environ.get("WINEPREFIX", os.path.expanduser("~/.wine"))
LOCAL = os.path.join(PREFIXE, "drive_c/users", UTILISATEUR, "AppData/Local/AETHRYON/SmartCut")
ROAMING = os.path.join(PREFIXE, "drive_c/users", UTILISATEUR, "AppData/Roaming")
PANNEAU = os.path.join(ROAMING, "Adobe/CEP/extensions/fr.aethryon.smartcut")
MOTEUR = os.path.join(LOCAL, "moteur")
ANNONCE = json.load(open(os.path.join(PAQUET, "latest.json"), encoding="utf-8"))
ZIP = "/" + ANNONCE["file"]
# Fichiers du paquet annoncé, lus dans l'archive : tous (SHA256SUMS compris), et ceux que le Desktop pose (panneau, moteur).
with zipfile.ZipFile(os.path.join(PAQUET, ANNONCE["file"])) as _z:
    _noms = [i.filename.split("/", 1)[1] for i in _z.infolist() if not i.is_dir()]
N_ARCHIVE = len(_noms)
N_POSES = sum(1 for n in _noms if n.startswith(("extension/fr.aethryon.smartcut/", "moteur/")))


def processus():
    """Processus du préfixe (diagnostic d'un essai du moteur bloqué)."""
    return subprocess.run(["ps", "-eo", "pid,stat,etime,args"], capture_output=True, text=True).stdout.splitlines()


def lancer(*args, attendu=0):
    t = time.time()
    p = subprocess.run([WINE, EXE, *args], env=ENV, capture_output=True, text=True, timeout=1200)
    duree = round(time.time() - t, 1)
    lignes = [json.loads(l) for l in p.stdout.splitlines() if l.startswith("{")]
    fin = lignes[-1] if lignes else {}
    if p.returncode != attendu:
        print(p.stdout[-3000:], p.stderr[-2000:], file=sys.stderr)
    return p.returncode, fin, [l["avance"] for l in lignes if "avance" in l], duree


def etat(complet=False):
    return lancer("etat", *(["--complet"] if complet else []))[1]["etat"]


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


print(f"Wine : {subprocess.run([WINE, '--version'], capture_output=True, text=True).stdout.strip()} ; profil {PROFIL} ; serveur https://127.0.0.1:{PORT}/", flush=True)
MESURES["wine"] = subprocess.run([WINE, "--version"], capture_output=True, text=True).stdout.strip()

# 1. Absent, annonce.
e = etat()
note(e["statut"] == "absent", f"état initial : {e['statut']}")
c, r, _, _ = lancer("rechercher")
note(c == 0 and r["recherche"]["annonce"]["version"] == ANNONCE["version"] and r["recherche"]["annonce"]["sha256"] == ANNONCE["sha256"],
     f"annonce lue en HTTPS : {r.get('recherche', {}).get('annonce', {}).get('fichier')}")

# 2. Installation du vrai paquet.
c, r, pas, duree = lancer("installer")
MESURES["installation_s"] = duree
f = r.get("fin", {})
essai = f.get("essai") or {}
note(c == 0 and f.get("version") == ANNONCE["version"], f"installation de {ANNONCE['file']} en {duree} s (code {c})")
tele = [x for x in pas if x["etape"] == "telechargement"]
verif = [x for x in pas if x["etape"] == "verification" and x.get("fichiersTotal")]
note(bool(tele) and tele[-1]["fait"] == ANNONCE["size"] == tele[-1]["total"], f"téléchargement : {tele[-1]['fait'] if tele else 0} octets reçus sur {ANNONCE['size']} annoncés ({len(tele)} avancements)")
note(bool(verif) and verif[-1]["fichiers"] == verif[-1]["fichiersTotal"] == N_ARCHIVE, f"vérification : {verif[-1]['fichiers'] if verif else 0} fichiers sur {verif[-1]['fichiersTotal'] if verif else '?'} contre SHA256SUMS")
note(essai.get("ok") is True and essai.get("paroles") == 2, f"essai du moteur (vrai python.exe sous Wine) : {essai.get('message')} ; Python {essai.get('python')} ; {essai.get('ffmpeg')}")
MESURES["essai"] = essai
plan = os.path.join(LOCAL, "essai-installation.json")
if os.path.isfile(plan):
    p = json.load(open(plan, encoding="utf-8"))
    paroles = [x for x in p.get("evenements", []) if x.get("genre") == "parole"]
    note(len(paroles) == 2, f"plan du moteur : {len(paroles)} passages de parole ({', '.join(x['debut'] + '→' + x['fin'] for x in paroles)})")
else:
    note(False, "plan du moteur absent")
note(os.path.isfile(os.path.join(PANNEAU, "CSXS/manifest.xml")) and os.path.isfile(os.path.join(PANNEAU, "META-INF/signatures.xml")), "panneau dans %APPDATA%\\Adobe\\CEP\\extensions\\fr.aethryon.smartcut")
note(os.path.isfile(os.path.join(MOTEUR, "python/python.exe")) and os.path.isfile(os.path.join(MOTEUR, "ffmpeg/bin/ffmpeg.exe")), "moteur dans %LOCALAPPDATA%\\AETHRYON\\SmartCut\\moteur")
scripts = [os.path.join(d, n) for base in (LOCAL, os.path.join(ROAMING, "Adobe/CEP")) for d, _, fs in os.walk(base) for n in fs if n.lower().endswith((".cmd", ".ps1"))]
scripts = [s for s in scripts if not s.startswith(MOTEUR + "/")]
note(not scripts, f"aucun script du paquet posé hors du moteur ({len(scripts)})")
note(not [x for x in REQUETES if x.endswith((".cmd", ".ps1"))], "aucun script téléchargé à part")
journal = open(os.path.join(LOCAL, "installation.log"), encoding="utf-8").read() if os.path.isfile(os.path.join(LOCAL, "installation.log")) else ""
note(f"{N_ARCHIVE} fichiers conformes à SHA256SUMS" in journal and "moteur OK : 2 passage(s)" in journal, "journal installation.log (format d'installer.ps1)")

# 3. À jour, vérification complète, pas de nouveau téléchargement.
e = etat(complet=True)
note(e["statut"] == "installe" and e["version"] == ANNONCE["version"] and e["releve"] and e["verification"] == "complet" and e["fichiers"] == N_POSES,
     f"état : {e['statut']} {e['version']}, vérification {e['verification']} de {e['fichiers']} fichiers")
n_zip = REQUETES.count(ZIP)
c, r, _, _ = lancer("mettre-a-jour")
note(c == 0 and r["fin"]["deja"] is True and REQUETES.count(ZIP) == n_zip, "« Mettre à jour » à jour : rien de téléchargé")
c, r, _, _ = lancer("rechercher")
note(c == 0 and r["recherche"]["miseAJour"] is False, "annonce relue : pas de mise à jour")

# 4. Premiere Pro ouvert.
if FAUX_PREMIERE:
    shutil.copy(FAUX_PREMIERE, os.path.join(ESSAI, "Adobe Premiere Pro.exe"))
    pp = subprocess.Popen([WINE, os.path.join(ESSAI, "Adobe Premiere Pro.exe")], env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(4)
    e = etat()
    note(e.get("premiereOuvert") is True, f"Premiere Pro vu ouvert par la plateforme Windows (ToolHelp) : {e.get('premiereOuvert')}")
    avant = sha(os.path.join(MOTEUR, "python/python.exe"))
    c, r, _, _ = lancer("reparer", attendu=2)
    note(c == 2 and r.get("echec", {}).get("code") == "premiere-ouvert", f"réparer refusé : {r.get('echec', {}).get('message')}")
    c, r, _, _ = lancer("desinstaller", attendu=2)
    note(c == 2 and r.get("echec", {}).get("code") == "premiere-ouvert", "désinstaller refusé")
    note(sha(os.path.join(MOTEUR, "python/python.exe")) == avant and etat()["statut"] == "installe", "rien n'a changé")
    subprocess.run([WINE, "taskkill", "/f", "/im", "Adobe Premiere Pro.exe"], env=ENV, capture_output=True)
    pp.wait(timeout=30)
    time.sleep(2)
    note(etat().get("premiereOuvert") is False, "Premiere Pro fermé")
else:
    note(False, "FAUX_PREMIERE absent : essai « Premiere ouvert » non fait")

# 5. Fichier supprimé → incomplet → Réparer.
os.remove(os.path.join(MOTEUR, "ffmpeg/bin/ffprobe.exe"))
e = etat()
note(e["statut"] == "incomplet" and any("ffprobe.exe" in x for x in e["problemes"]), f"ffprobe.exe supprimé : {e['statut']} ({e['problemes'][:1]})")
c, r, _, duree = lancer("reparer")
note(c == 0 and r["fin"]["essai"]["ok"] and os.path.isfile(os.path.join(MOTEUR, "ffmpeg/bin/ffprobe.exe")), f"réparation en {duree} s, essai du moteur : {r.get('fin', {}).get('essai', {}).get('message')}")
MESURES["reparation_s"] = duree
if not r.get("fin", {}).get("essai", {}).get("ok"):
    MESURES["processus_apres_essai_bloque"] = [l for l in processus() if "<defunct>" not in l]
note(etat(complet=True)["statut"] == "installe", "après réparation : vérification complète bonne")

# 6. Coupure brutale en pleine bascule, reprise.
marqueur = os.path.join(MOTEUR, "marqueur-avant-coupure.txt")
open(marqueur, "w").write("version en place avant la coupure\n")
c, r, _, _ = lancer("reparer", "--couper", "moteur-pose", attendu=3)
e = etat()
note(c == 3 and e["basculeInterrompue"] and e["statut"] == "incomplet", f"coupure simulée au point « moteur-pose » : {e['statut']}, bascule interrompue {e['basculeInterrompue']}")
c, r, _, _ = lancer("reprendre")
e = r["etat"]
note(e["statut"] == "installe" and not e["basculeInterrompue"] and os.path.isfile(marqueur), "reprise : version précédente remise (marqueur présent)")
restes = [n for d in (LOCAL, os.path.join(ROAMING, "Adobe/CEP")) for n in os.listdir(d) if n.startswith(("SmartCut-", "moteur-", "telechargement-", "bascule-"))]
note(not restes, f"aucun dossier de travail laissé : {restes}")
c, r, _, _ = lancer("reparer")
e2 = r.get("fin", {}).get("essai") or {}
note(c == 0 and not os.path.exists(marqueur) and etat(complet=True)["statut"] == "installe" and e2.get("ok") is True, f"réparation après la reprise, essai du moteur : {e2.get('message')}")

# 7. Désinstallation.
cache = os.path.join(LOCAL, "cache/essai.bin")
os.makedirs(os.path.dirname(cache), exist_ok=True)
open(cache, "wb").write(b"cache")
c, r, _, _ = lancer("desinstaller")
note(c == 0 and not os.path.exists(PANNEAU) and not os.path.exists(MOTEUR) and os.path.isfile(cache) and os.path.isfile(os.path.join(LOCAL, "installation.log")),
     f"désinstallation : panneau et moteur retirés, cache et journal gardés ({len(r.get('retrait', {}).get('retires', []))} retirés)")
note(etat()["statut"] == "absent", "état après désinstallation : absent")
c, r, _, _ = lancer("desinstaller", "--tout")
note(c == 0 and not os.path.exists(LOCAL), "désinstallation avec suppression des données : R\\SmartCut retiré")
MESURES["requetes"] = {"latest.json": REQUETES.count("/latest.json"), ANNONCE["file"]: REQUETES.count(ZIP)}

json.dump({"lignes": LIGNES, "echecs": ECHECS, "mesures": MESURES}, open(os.path.join(ESSAI, "resultats-smartcut.json"), "w"), ensure_ascii=False, indent=1)
print(f"\nVÉRIFICATIONS : {len(LIGNES)}, ÉCHECS : {len(ECHECS)}")
print("ESSAI SMARTCUT SOUS WINE : TOUS RÉUSSIS" if not ECHECS else "ESSAI SMARTCUT SOUS WINE : ÉCHECS")
sys.exit(1 if ECHECS else 0)
