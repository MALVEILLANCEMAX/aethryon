#!/usr/bin/env python3
"""Annonce d'AETHRYON SmartCut : downloads/smartcut/latest.json (lue par AETHRYON Desktop, Intégrations › SmartCut).

Schéma EXACT, celui de l'annonce du Desktop (latest-desktop.py) : {"version", "file", "sha256", "size", "released", "notes"}
  version   version du paquet (celle du manifeste du panneau, ExtensionBundleVersion) ;
  file      nom du paquet publié, AETHRYON-SmartCut-<version>[-beta[.n]].zip, servi sous /downloads/smartcut/ ;
  sha256    empreinte du paquet (minuscules), identique à sa ligne de SHA256SUMS ; size : taille en octets ;
  released  AAAA-MM-JJ, date de la section de smartcut/CHANGELOG.md ; notes : lignes « - … » de cette section.

  Écrire  : latest-smartcut.py --paquet AETHRYON-SmartCut-X.zip --version 0.2.0 --notes smartcut/CHANGELOG.md --sortie latest.json
  Vérifier : latest-smartcut.py --verifier latest.json --paquet <paquet publié> --sha256sums <SHA256SUMS publié>
"""
import argparse
import hashlib
import json
import os
import re
import sys

VERSION = re.compile(r"^\d{1,5}\.\d{1,5}\.\d{1,5}(-beta\.\d{1,5})?$")
FICHIER = re.compile(r"^AETHRYON-SmartCut-\d{1,5}\.\d{1,5}\.\d{1,5}(-beta(\.\d{1,5})?)?\.zip$")


def section(changelog, version):
    lignes = open(changelog, encoding="utf-8").read().splitlines()
    tete = re.compile(r"^##\s+\[?%s\]?\s+[—–-]\s+(\d{4}-\d{2}-\d{2})\s*$" % re.escape(version))
    for i, l in enumerate(lignes):
        m = tete.match(l)
        if m:
            notes = []
            for x in lignes[i + 1:]:
                if x.startswith("## "):
                    break
                n = re.match(r"^[-*]\s+(.+)$", x.strip())
                if n:
                    notes.append(re.sub(r"\*\*([^*]*)\*\*", r"\1", re.sub(r"`([^`]*)`", r"\1", n.group(1))).strip())
            return m.group(1), notes
    sys.exit("CHANGELOG : aucune section « ## %s — AAAA-MM-JJ »" % version)


def valider(r):
    assert set(r) == {"version", "file", "sha256", "size", "released", "notes"}, "champs : %s" % sorted(r)
    assert VERSION.match(r["version"]), "version"
    assert FICHIER.match(r["file"]), "file"
    assert r["file"].startswith("AETHRYON-SmartCut-%s" % r["version"].split("-")[0]), "file ≠ version"
    assert re.fullmatch(r"[0-9a-f]{64}", r["sha256"]), "sha256"
    assert isinstance(r["size"], int) and 0 < r["size"] <= 256 * 1024 * 1024, "size"
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["released"]), "released"
    assert isinstance(r["notes"], list) and len(r["notes"]) <= 30 and all(isinstance(n, str) for n in r["notes"]), "notes"


def empreinte(chemin):
    h = hashlib.sha256()
    taille = 0
    with open(chemin, "rb") as f:
        for bloc in iter(lambda: f.read(1 << 20), b""):
            h.update(bloc)
            taille += len(bloc)
    return h.hexdigest(), taille


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--paquet", required=True)
    ap.add_argument("--version")
    ap.add_argument("--notes")
    ap.add_argument("--sortie")
    ap.add_argument("--verifier")
    ap.add_argument("--sha256sums")
    a = ap.parse_args()
    sha, taille = empreinte(a.paquet)
    if a.verifier:
        r = json.load(open(a.verifier, encoding="utf-8"))
        try:
            valider(r)
            assert r["file"] == os.path.basename(a.paquet), "file ≠ paquet publié (%s)" % os.path.basename(a.paquet)
            assert r["sha256"] == sha and r["size"] == taille, "empreinte ou taille ≠ paquet publié"
            if a.sha256sums:
                lignes = [l.split() for l in open(a.sha256sums, encoding="utf-8").read().splitlines() if l.strip()]
                assert [sha, r["file"]] in [[x[0], x[-1].lstrip("*")] for x in lignes], "absent de SHA256SUMS ou empreinte différente"
        except AssertionError as e:
            sys.exit("latest.json de SmartCut incohérent : %s" % e)
        print("latest.json de SmartCut cohérent : %s, version %s, sha256 %s…" % (r["file"], r["version"], sha[:16]))
        return
    if not (a.version and a.notes and a.sortie):
        sys.exit("--version, --notes et --sortie sont requis pour écrire l'annonce")
    publiee, notes = section(a.notes, a.version)
    r = {"version": a.version, "file": os.path.basename(a.paquet), "sha256": sha, "size": taille, "released": publiee, "notes": notes[:8]}
    valider(r)
    with open(a.sortie, "w", encoding="utf-8") as f:
        json.dump(r, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("annonce écrite : %s (%s, %d octets)" % (a.sortie, r["file"], r["size"]))


if __name__ == "__main__":
    main()
