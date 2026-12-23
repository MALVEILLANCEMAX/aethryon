# Préparation commune des essais du setup SOUS WINE 8 (à charger avec « . ») : Wine et un préfixe neuf, faux Premiere,
# chemins de l'utilisateur, petites fonctions. ok et ko tiennent le compte des échecs dans ECHECS.
set -u
export WINEDEBUG=-all
# Locale UTF-8 : sans elle, Wine lit mal les noms accentués des fichiers Linux (« Icône » → « IcC4ne »), ce que Windows
# ne fait pas (même règle que les essais Wine du Desktop).
export LANG=C.UTF-8 LC_ALL=C.UTF-8
DEPOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
ECHECS=0
ok() { echo "OK    $*"; }
ko() { echo "ÉCHEC $*"; ECHECS=$((ECHECS+1)); }

export DEBIAN_FRONTEND=noninteractive
if ! command -v wine >/dev/null 2>&1; then
  dpkg --add-architecture i386 && apt-get update -qq && apt-get install -y -qq --no-install-recommends wine wine64 wine32:i386 python3 python3-lxml python3-cryptography xmlsec1 openssl unzip >/dev/null 2>&1
fi
W=/usr/lib/wine/wine
rm -rf ~/.wine; timeout 300 $W wineboot -i >/dev/null 2>&1; $W winecfg -v win10 >/dev/null 2>&1
# Wine 8 n'a pas bcryptprimitives.dll (ProcessPrng, utilisé par la bibliothèque standard de Rust) : remplaçant
# d'essai seulement, jamais livré (même procédé que les essais du Desktop).
x86_64-w64-mingw32-gcc -shared -O2 -o /tmp/bcryptprimitives.dll "$DEPOT/desktop/essais-wine/bcryptprimitives-wine.c" -ladvapi32 -Wl,--kill-at && cp /tmp/bcryptprimitives.dll ~/.wine/drive_c/windows/system32/
# Faux « Adobe Premiere Pro.exe » (ressource de version 26.5.2.13, rien d'Adobe) pour la détection.
(cd "$DEPOT/desktop/essais-wine/faux-premiere" && x86_64-w64-mingw32-windres version.rc -O coff -o /tmp/version.o && x86_64-w64-mingw32-gcc -O2 main.c /tmp/version.o -o /tmp/faux.exe)
P="$HOME/.wine/drive_c/Program Files/Adobe/Adobe Premiere Pro 2026"
mkdir -p "$P" && cp /tmp/faux.exe "$P/Adobe Premiere Pro.exe"

U=$(ls -d ~/.wine/drive_c/users/*/ | grep -v Public | head -1)
NOMU=$(basename "$U")
L="$U/AppData/Local"
R="$U/AppData/Roaming"
INST="$L/Programs/AETHRYON"
EXT="$R/Adobe/CEP/extensions/fr.aethryon.premiere"
NAV="$L/AETHRYON/extension"
ID_PROD=necpohicddjeaeaaomaakehcbccapabg
K='HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\AETHRYON'
reg_val() { $W reg query "$1" /v "$2" 2>/dev/null | tr -d '\r' | grep -i " $2 " | sed -E 's/.*REG_[A-Z]+ +//'; }
reg_existe() { $W reg query "$1" >/dev/null 2>&1; }
attendre_fichier() { for _ in $(seq 1 120); do [ -s "$1" ] && return 0; sleep 1; done; return 1; }
json() { python3 -I -c "import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))" "$@"; }
# Identifiant Chrome d'un manifest.json (SHA-256 de la clé publique, 32 premiers chiffres écrits a–p).
# Version de l'extension CEP installée (ExtensionBundleVersion de son manifeste).
version_cep() { grep -o 'ExtensionBundleVersion="[^"]*"' "$EXT/CSXS/manifest.xml" 2>/dev/null | head -1 | cut -d'"' -f2; }
id_nav() { python3 -I -c "import json,sys,base64,hashlib; k=json.load(open(sys.argv[1]))['key']; print(''.join(chr(97+int(c,16)) for c in hashlib.sha256(base64.b64decode(k)).hexdigest()[:32]))" "$1" 2>/dev/null; }
# Empreinte d'un arbre (chemins relatifs et SHA-256 de chaque fichier ; $2 : motif -path écarté) : « inchangé » avant / après.
empreinte_arbre() { [ -d "$1" ] || { echo absent; return; }; (cd "$1" && find . -type f -not -path "${2:-./rien}" -print0 | sort -z | xargs -0 -r sha256sum) | sha256sum | cut -c1-16; }
empreinte() { [ -f "$1" ] && sha256sum < "$1" | cut -c1-16 || echo absent; }
