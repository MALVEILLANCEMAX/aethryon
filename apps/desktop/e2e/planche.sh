#!/usr/bin/env bash
# Assemble des captures côte à côte. Usage : planche.sh sortie.png a.png b.png [c.png d.png]
set -eu
s=$1; shift
n=$#; args=(); for f in "$@"; do args+=(-i "$f"); done
if [ "$n" = 2 ]; then ffmpeg -v error -y "${args[@]}" -filter_complex "hstack=inputs=2" "$s"
else ffmpeg -v error -y "${args[@]}" -filter_complex "[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack" "$s"; fi
