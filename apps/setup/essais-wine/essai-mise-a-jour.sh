#!/bin/bash
# Mise à jour automatique SOUS WINE 8, avec les setups témoins de construire-temoins.sh : `--mettre-a-jour` comme le lance
# un ancien AETHRYON Desktop (aucun autre argument), attente de sa fermeture, réouverture de la nouvelle version ou, après
# un échec, de l'ancienne ; mode silencieux (--attendre, --relancer) ; dossier outils\ ; installation neuve.
# Wine n'est PAS Windows : sans WebView2, la page du setup ne s'ouvre pas (l'opération se fait sans elle), et AETHRYON
# Desktop est un témoin. Le dessin, le passage d'une fenêtre à l'autre et l'antivirus restent à voir sous Windows.
#   VERSION=… VERSION_MAJ=… [SETUP_PRECEDENT=<setup PUBLIÉ précédent>] essai-mise-a-jour.sh
. "$(dirname "$0")/commun.sh"
# Écran virtuel : sans lui, Wine ne crée aucune fenêtre (ni celle de l'instance unique, ni celle du témoin).
command -v Xvfb >/dev/null || apt-get install -y -qq --no-install-recommends xvfb >/dev/null 2>&1
Xvfb :77 -screen 0 1280x800x24 >/dev/null 2>&1 & export DISPLAY=:77; sleep 1
# L'interface du setup (Tauri) s'arrête sous Wine 8, qui numérote autrement les fonctions du mode sombre de Windows 10 ;
# présentée comme Windows 8.1, elle ne les appelle pas. Elle va alors jusqu'à l'absence de WebView2.
$W reg add 'HKCU\Software\Wine\AppDefaults\aethryon-setup-ui.exe' /v Version /d win81 /f >/dev/null 2>&1
T1=/tmp/temoins/1/setup.exe; T2=/tmp/temoins/2/setup.exe; V1=$VERSION; V2=$VERSION_MAJ
VU="$L/AETHRYON-temoin.log"
# Sorties vers des fichiers : AETHRYON Desktop, relancé par le setup, garderait un tube ouvert.
lancer() { timeout 300 $W "$@" > /tmp/lancer.log 2>&1; local c=$?; FIN=$(date +%s%3N); return $c; }
desktop() { $W "$INST/aethryon-desktop.exe" "$@" > /tmp/desktop.log 2>&1 & sleep 1.2; PID=$(grep -a ' debut' "$VU" | tail -1 | cut -d' ' -f3); }
# Le « taskkill » 32 bits de Wine ne trouve pas les programmes 64 bits : arrêt par leur processus Linux.
arreter() { pkill -f '[a]ethryon-desktop\.exe'; sleep 1; : > "$VU"; }
# Un fichier de AppData tenu sans partage, comme par un antivirus.
verrouiller() { $W /tmp/temoins/verrou.exe --verrouiller "C:\\users\\$NOMU\\AppData\\$1" >/dev/null 2>&1 & sleep 1; }
deverrouiller() { pkill -f '[v]errou\.exe --verrouiller'; sleep 1; }
vivants() { pgrep -fc '[a]ethryon-desktop\.exe'; }
# Ce que le témoin a noté : heure (ms) de la première ligne d'une version, d'une action.
heure() { grep -a "^[0-9]* $1 [0-9]* $2" "$VU" | head -1 | cut -d' ' -f1; }
lancements() { grep -a " debut" "$VU" | cut -d' ' -f2,4- | sed 's/ *$//' | tr '\n' '|'; }
journal() { cat "$L/AETHRYON/journaux/"setup-*.log 2>/dev/null | tr -d '\r'; }
outils_de() { (cd "/tmp/temoins/$1/outils" && find . -type f | sort | xargs sha256sum) | cmp -s - <(cd "$INST/outils" && find . -type f | sort | xargs sha256sum); }
seul() { [ "$(vivants)" -ge 1 ] && [ "$(grep -ac ' debut' "$VU")" = "$1" ]; }

echo "--- 1. Installation neuve, silencieuse, avec --relancer"
lancer "$T1" --silencieux --installer --relancer --rapport 'Z:\tmp\m1.json'; C=$?
[ $C -eq 0 ] && ok "installation : code 0" || ko "installation : code $C ($(json /tmp/m1.json 'd.get("erreur")' 2>&1 | tail -1))"
[ "$(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')" = "C:\\users\\$NOMU\\Downloads\\AETHRYON" ] && [ -d "$U/Downloads/AETHRYON" ] && ok "dossier des médias créé dans Téléchargements\\AETHRYON" || ko "dossier des médias : $(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')"
outils_de 1 && ok "outils\\ posé : $(cd "$INST" && find outils -type f | sort | tr '\n' ' ')(SHA-256 identiques)" || ko "outils\\ : $(ls -R "$INST/outils" 2>&1 | tr '\n' ' ')"
[ "$(json "$INST/installation.json" 'len([f for f in d["fichiers"] if "\\outils\\" in f["chemin"]])')" = 5 ] && ok "installation.json : les 5 fichiers de outils\\ avec leur empreinte" || ko "inventaire : $(json "$INST/installation.json" '[f["chemin"] for f in d["fichiers"]]')"
sleep 2; [ "$(lancements)" = "$V1 debut|" ] && seul 1 && ok "AETHRYON Desktop ouvert par le setup (un seul processus, encore vivant)" || ko "lancements : $(lancements) vivants : $(vivants)"
arreter

echo "--- 2. Échec de la mise à jour, lancée par un ancien Desktop (--mettre-a-jour seul) : outils\\ffmpeg.exe verrouillé"
AVANT=$(empreinte_arbre "$INST"); ECFG=$(empreinte "$R/AETHRYON/config.json")
verrouiller 'Local\Programs\AETHRYON\outils\ffmpeg.exe'; desktop --duree 3000
lancer "$T2" --mettre-a-jour; C=$?
[ $C -eq 1 ] && ok "code 1" || ko "code $C"
journal | grep -q "remis en place .*aethryon-desktop.exe" && ok "retour arrière : aethryon-desktop.exe, déjà remplacé, remis en place ($(journal | grep -c 'verrouillé') message « verrouillé » au journal)" || ko "journal : $(journal | tail -5)"
deverrouiller
[ "$(empreinte_arbre "$INST")" = "$AVANT" ] && [ "$(empreinte "$R/AETHRYON/config.json")" = "$ECFG" ] && [ "$(reg_val "$K" DisplayVersion)" = "$V1" ] && ok "installation $V1 identique octet pour octet, config.json aussi" || ko "installation changée : $(ls -a "$INST" | tr '\n' ' ')"
[ "$(lancements)" = "$V1 debut --duree 3000|$V1 debut|" ] && seul 2 && ok "ANCIENNE version $V1 rouverte (processus vivant), sans --apres-maj" || ko "lancements : $(lancements) vivants : $(vivants)"
arreter

echo "--- 3. Échec en mode silencieux (--attendre, --relancer) : config.json illisible, jamais pris pour absent"
verrouiller 'Roaming\AETHRYON\config.json'; desktop --duree 3000
lancer "$T2" --silencieux --mettre-a-jour --attendre "$PID" --relancer --rapport 'Z:\tmp\m3.json'; C=$?
deverrouiller
[ $C -eq 1 ] && [ "$(json /tmp/m3.json 'd["succes"], [x for x in d["retourArriere"] if x.startswith("ÉCHEC")]')" = "(False, [])" ] && ok "code 1, retour arrière sans erreur : $(json /tmp/m3.json 'd["erreur"]' | cut -c1-120)" || ko "code $C, $(json /tmp/m3.json 'd["retourArriere"]')"
json /tmp/m3.json 'd["erreur"]' | grep -q '^Lecture de .*config.json impossible' && [ "$(empreinte "$R/AETHRYON/config.json")" = "$ECFG" ] && ok "réglages de l'utilisateur gardés octet pour octet" || ko "config.json : $(cat "$R/AETHRYON/config.json" 2>&1 | head -c 300)"
[ "$(empreinte_arbre "$INST")" = "$AVANT" ] && [ "$(lancements)" = "$V1 debut --duree 3000|$V1 debut|" ] && ok "ancienne version $V1 intacte et rouverte" || ko "lancements : $(lancements)"
arreter

echo "--- 4. Mise à jour réussie, lancée par un ancien Desktop (--mettre-a-jour seul), qui se ferme 5 s après"
# Réglages changés dans AETHRYON Desktop depuis l'installation (et une clé inconnue du setup).
mkdir -p "$U/Desktop/Mes médias"
python3 -I - "$R/AETHRYON/config.json" "C:\\users\\$NOMU\\Desktop\\Mes médias" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
d.update(dossierMedias=sys.argv[2], dossiersSurveilles=[sys.argv[2], "D:\\Rushes"], surveillance=False, demarrageAuto=False, theme="clair", autre={"a": 1})
d["notifications"] = {"mediaPret": False, "importReussi": True, "erreurs": True}
json.dump(d, open(sys.argv[1], "w"))
PY
# Seule la date de pose de l'extension Premiere Pro a le droit de changer.
reglages() { json "$R/AETHRYON/config.json" '(d["premiere"]["extensionCep"].pop("installeeLe"), json.dumps(d, sort_keys=True))[1]'; }
REG=$(reglages)
desktop --duree 5000
lancer "$T2" --mettre-a-jour; C=$?
[ $C -eq 0 ] && [ "$(reg_val "$K" DisplayVersion)" = "$V2" ] && ok "code 0, DisplayVersion $V2" || ko "code $C, DisplayVersion $(reg_val "$K" DisplayVersion)"
[ "$(lancements)" = "$V1 debut --duree 5000|$V2 debut --apres-maj $V2|" ] && seul 2 && ok "NOUVELLE version rouverte (--apres-maj $V2), processus vivant" || ko "lancements : $(lancements) vivants : $(vivants)"
F=$(heure "$V1" fin); D2=$(heure "$V2" debut); FE=$(heure "$V2" fenetre)
[ -n "$F" ] && [ "$F" -lt "$D2" ] && ok "ancien Desktop attendu, pas fermé de force : il finit $((D2-F)) ms avant l'ouverture du nouveau ($(journal | grep -o "attendue [0-9]* ms" | tail -1))" || ko "fin de l'ancien : « $F », nouveau : « $D2 »"
[ -n "$FE" ] && [ "$FE" -le "$FIN" ] && ok "le setup se ferme après l'arrivée de la fenêtre du Desktop ($((FIN-FE)) ms après) : pas de trou" || ko "fenêtre : « $FE », fin du setup : $FIN"
journal | grep -q "Mise à jour sans fenêtre" && ok "sans WebView2, l'opération s'est faite sans la page ($(journal | grep -o 'Mise à jour sans fenêtre.*' | tail -1 | cut -c1-90))" || ko "journal sans « Mise à jour sans fenêtre »"
outils_de 2 && [ ! -e "$INST/outils/licences" ] && ok "outils\\ mis à jour : $(cd "$INST" && find outils | sort | tr '\n' ' ')(remplacés, ajouté, disparus retirés)" || ko "outils\\ : $(cd "$INST" && find outils | sort | tr '\n' ' ')"
[ -z "$(ls -a "$INST" | grep '^\.retour')" ] && ok "aucune sauvegarde restante" || ko "restes : $(ls -a "$INST" | tr '\n' ' ')"
[ "$(reglages)" = "$REG" ] && ok "config.json gardé : $(echo "$REG" | cut -c1-230)…" || ko "config.json changé : $REG → $(reglages)"
[ -z "$(reg_val 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' 'AETHRYON Desktop')" ] && ok "démarrage avec Windows resté coupé" || ko "démarrage avec Windows remis"
arreter

echo "--- 5. « Installer le panneau » : panneau Premiere Pro retiré, réparation sans un clic par le setup de la même version"
PANNEAU=$(empreinte_arbre "$EXT"); rm -rf "$EXT"; echo abîmé > "$INST/outils/qjs.exe"; rm -f "$INST/outils/swscale-9.dll"
desktop --duree 2500
lancer "$T2" --mettre-a-jour --attendre "$PID" --position 40,40; C=$?
[ $C -eq 0 ] && [ -n "$(version_cep)" ] && [ "$(empreinte_arbre "$EXT")" = "$PANNEAU" ] && ok "code 0, panneau $(version_cep) reposé octet pour octet" || ko "code $C, panneau : $(ls -R "$EXT" 2>&1 | tr '\n' ' ')"
outils_de 2 && ok "outils\\ remis en état" || ko "outils\\ : $(ls -R "$INST/outils" 2>&1 | tr '\n' ' ')"
[ "$(lancements)" = "$V2 debut --duree 2500|$V2 debut --apres-maj $V2|" ] && seul 2 && ok "AETHRYON Desktop attendu, puis rouvert" || ko "lancements : $(lancements) vivants : $(vivants)"
arreter

echo "--- 6. --mettre-a-jour avec un setup plus ANCIEN : rien n'est remplacé, l'application est rouverte"
AVANT=$(empreinte_arbre "$INST"); desktop --duree 2500
lancer "$T1" --mettre-a-jour; C=$?
[ $C -eq 0 ] && [ "$(empreinte_arbre "$INST")" = "$AVANT" ] && [ "$(lancements)" = "$V2 debut --duree 2500|$V2 debut|" ] && ok "code 0, installation $V2 inchangée et rouverte" || ko "code $C, lancements : $(lancements)"
arreter

echo "--- 7. Interface du setup tuée en pleine mise à jour : l'amorce la refait sans elle"
echo abîmé > "$INST/outils/qjs.exe"
(for _ in $(seq 1 100); do pgrep -f '[a]ethryon-setup-ui\.exe' >/dev/null && sleep 1 && ${W}64 taskkill /f /im aethryon-setup-ui.exe && break; sleep 0.1; done) >/tmp/tuer.log 2>&1 &
lancer "$T2" --mettre-a-jour; C=$?
[ $C -eq 0 ] && outils_de 2 && [ "$(lancements)" = "$V2 debut --apres-maj $V2|" ] && journal | grep -q "Mode silencieux : .*--mettre-a-jour.*--silencieux --relancer" && ok "code 0 : reprise en mode silencieux, outils\\ réparé, application rouverte" || ko "code $C, lancements : $(lancements) ; $(cat /tmp/tuer.log | tr -d '\r' | tail -2)"
[ -z "$(find "$INST" -name '.retour*' -o -name '*.nouveau')" ] && ok "rien ne reste de l'essai interrompu" || ko "restes : $(find "$INST" -name '.retour*' -o -name '*.nouveau' | tr '\n' ' ')"
ls ~/.wine/drive_c/users/*/Temp /tmp 2>/dev/null | grep -q '^AETHRYON-Setup-[0-9]' && ko "dossiers temporaires restants : $(ls ~/.wine/drive_c/users/*/Temp /tmp | grep '^AETHRYON-Setup' | tr '\n' ' ')" || ok "dossiers temporaires de l'amorce nettoyés"
arreter

echo "--- 8. Désinstallation pendant qu'un outil et l'application tournent"
echo "média" > "$U/Downloads/AETHRYON/clip.mp4"
desktop; $W "$INST/outils/ffmpeg.exe" >/dev/null 2>&1 & sleep 2
rm -f /tmp/m8.json; lancer "$INST/AETHRYON-Setup.exe" --desinstaller --silencieux --rapport 'Z:\tmp\m8.json'
attendre_fichier /tmp/m8.json; sleep 6
[ "$(json /tmp/m8.json 'd["succes"]')" = True ] && [ ! -e "$INST" ] && ok "dossier d'installation entièrement retiré, outils\\ compris" || ko "restes : $(find "$INST" 2>/dev/null | tr '\n' ' ')"
[ -f "$U/Downloads/AETHRYON/clip.mp4" ] && ok "médias gardés dans Téléchargements\\AETHRYON" || ko "médias supprimés"
[ "$(vivants)" = 0 ] && ! pgrep -f 'outils.ffmpeg\.exe' >/dev/null && ok "application et outil arrêtés, rien n'est rouvert" || ko "encore vivants : $(pgrep -af 'ethryon-desktop|ffmpeg')"
arreter

if [ -n "${SETUP_PRECEDENT:-}" ] && [ -f "$SETUP_PRECEDENT" ]; then
  echo "--- 9. Depuis le setup PUBLIÉ précédent, réglages changés : --silencieux --mettre-a-jour --attendre --relancer"
  lancer "$SETUP_PRECEDENT" --silencieux --installer; C=$?
  VP=$(reg_val "$K" DisplayVersion); [ $C -eq 0 ] && ok "setup publié $VP installé (AETHRYON Desktop $(json "$INST/installation.json" 'd["versionDesktop"]'))" || ko "setup publié : code $C"
  [ "$(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')" = "C:\\users\\$NOMU\\Videos\\AETHRYON" ] && ok "il propose encore Vidéos\\AETHRYON" || echo "NOTE  dossier du setup publié : $(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')"
  # Un témoin tient la place de l'ancien Desktop en train de se fermer.
  mkdir -p /tmp/ancien && cp /tmp/temoins/1/aethryon-desktop.exe /tmp/ancien/ && { $W /tmp/ancien/aethryon-desktop.exe --duree 4000 >/dev/null 2>&1 & } ; sleep 1.2
  PID=$(grep -a ' debut' "$VU" | tail -1 | cut -d' ' -f3)
  lancer "$T1" --silencieux --mettre-a-jour --attendre "$PID" --relancer --rapport 'Z:\tmp\m9.json'; C=$?
  sleep 2
  [ $C -eq 0 ] && [ "$(reg_val "$K" DisplayVersion)" = "$V1" ] && ok "$VP → $V1 : code 0" || ko "code $C ($(json /tmp/m9.json 'd.get("erreur")' 2>&1 | tail -1))"
  [ -n "$(heure "$V1" fin)" ] && [ "$(lancements)" = "$V1 debut --duree 4000|$V1 debut --apres-maj $V1|" ] && ok "ancien processus attendu jusqu'à sa fin, nouvelle version rouverte avec --apres-maj $V1" || ko "lancements : $(lancements)"
  [ "$(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')" = "C:\\users\\$NOMU\\Videos\\AETHRYON" ] && ok "choix déjà fait gardé : Vidéos\\AETHRYON reste le dossier des médias" || ko "dossier des médias changé : $(json "$R/AETHRYON/config.json" 'd["dossierMedias"]')"
  outils_de 1 && ok "outils\\ ajouté par la mise à jour" || ko "outils\\ absent"
  arreter
  rm -f /tmp/m10.json; lancer "$INST/AETHRYON-Setup.exe" --desinstaller --silencieux --supprimer-extension-navigateur --rapport 'Z:\tmp\m10.json'; attendre_fichier /tmp/m10.json; sleep 6
  [ ! -e "$INST" ] && ok "désinstallation finale : dossier retiré" || ko "restes : $(find "$INST" | tr '\n' ' ')"
else
  echo "NOTE  section 9 non lancée : SETUP_PRECEDENT absent"
fi

echo
if [ $ECHECS -eq 0 ]; then echo "MISE À JOUR SOUS WINE : TOUS RÉUSSIS"; else echo "MISE À JOUR SOUS WINE : $ECHECS ÉCHEC(S)"; fi
exit $ECHECS
