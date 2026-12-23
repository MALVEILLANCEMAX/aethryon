// AETHRYON SmartCut : supprime les silences d'une séquence Premiere Pro (une NOUVELLE séquence ; l'originale ne bouge
// pas). Version 0.5 (2026-12-23 : écoute des raccords, montage par le texte, exports) après la 0.4 (nouvelle interface,
// 2026-11-23) et la 0.3, publiée en BÊTA le 2026-11-17 à la demande du propriétaire (jamais essayée dans un vrai Premiere
// Pro avant : d'où la bêta et le conseil d'essayer sur une copie). Paquet Windows servi par /downloads/smartcut/ :
// scripts/fetch-downloads.sh le copie après vérification de son empreinte ; deploy-web.sh et e2e/prod-smoke.mjs
// contrôlent le fichier servi ; AETHRYON Desktop l'installe depuis la même annonce (downloads/smartcut/latest.json).
// Le gaming (0.2, VALORANT) est archivé : aucune mention de Riot Games n'est plus nécessaire.

/** Paquet publié (même nom que SMARTCUT_PAQUET dans fetch-downloads.sh et deploy-web.sh). Versionné, donc immuable. */
export const SMARTCUT_PAQUET = "/downloads/smartcut/AETHRYON-SmartCut-0.5.0-beta.zip";
/** Version et poids écrits sur /smartcut (Mo ; scripts/fetch-downloads.sh refuse une publication d'un autre poids). */
export const SMARTCUT_VERSION = SMARTCUT_PAQUET.match(/-(\d+\.\d+\.\d+)-/)![1]!;
export const SMARTCUT_POIDS_MO = 113;
/** Page publique de SmartCut (2026-12-23). */
export const SMARTCUT_PAGE = "/smartcut";
