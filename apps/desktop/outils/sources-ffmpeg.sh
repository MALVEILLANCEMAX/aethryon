#!/usr/bin/env bash
# La LGPL demande de publier les sources avec le programme : une archive avec les sources exactes de FFmpeg et de ses
# bibliothèques, le script qui les construit, son essai et les licences. Servie par le site à côté de l'installateur.
# Usage : sources-ffmpeg.sh <dossier des archives> <LICENCES.txt> <dossier de sortie>
set -euo pipefail
ICI=$(cd "$(dirname "$0")" && pwd); ARCHIVES=$1; LICENCES=$2; SORTIE=$3
VERSION=$(sed -n 's/^V_FFMPEG=\([0-9.]*\).*/\1/p' "$ICI/construire-ffmpeg.sh")
NOM="AETHRYON-FFmpeg-$VERSION-sources"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/$NOM" "$SORTIE"
# Empreintes écrites dans le script de construction : ce sont bien les sources compilées, à l'octet près.
( cd "$ARCHIVES" && sed -n '/^cat <<.EOF.$/,/^EOF$/p' "$ICI/construire-ffmpeg.sh" | grep -E '^[0-9a-f]{64}  .*\.tar\.' | tee "$T/$NOM/SHA256SUMS" | sha256sum --quiet -c - )
while read -r _ f; do cp "$ARCHIVES/$f" "$T/$NOM/"; done < "$T/$NOM/SHA256SUMS"
cp "$ICI/construire-ffmpeg.sh" "$ICI/essais-ffmpeg.sh" "$LICENCES" "$T/$NOM/"
# Même contenu, même archive : dates, propriétaires et ordre figés.
tar --sort=name --mtime=2026-12-23T00:00:00Z --owner=0 --group=0 --numeric-owner -cf "$SORTIE/$NOM.tar" -C "$T" "$NOM"
echo "$NOM.tar : $(stat -c %s "$SORTIE/$NOM.tar") octets, $(tar -tf "$SORTIE/$NOM.tar" | grep -vc '/$') fichiers"
