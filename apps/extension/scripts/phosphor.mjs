// Icônes Phosphor de l'extension (3.10.0) : le SOUS-ENSEMBLE des tracés qu'elle emploie, copié depuis le jeu du site
// (web/src/ui/ph/ph.ts, généré par web/scripts/phosphor.mjs depuis @phosphor-icons/core 2.1.1, licence MIT). Graisse
// épaisse (« bold ») partout, graisse pleine (« fill ») pour la lecture et les glyphes des tuiles des produits, comme le
// site (docs/DESIGN.md § 7 ter : « des icônes pleines », jamais d'icône de marque). Un sous-ensemble plutôt que le jeu
// entier : chaque page de l'extension emballe ses icônes (le jeu complet pèse 50 Ko).
//   node scripts/phosphor.mjs           écrit src/shared/ph.gen.ts
//   node scripts/phosphor.mjs --check   échoue (code 1) si src/shared/ph.gen.ts n'est plus la copie exacte du site
// La licence MIT (web/src/ui/ph/LICENSE-phosphor.txt) part dans le paquet : assets/LICENSE-phosphor.txt (scripts/build.mjs).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "..", "web", "src", "ui", "ph", "ph.ts");
const SORTIE = join(ROOT, "src", "shared", "ph.gen.ts");

/** Noms du site (graisse épaisse) employés par l'extension : popup, réglages, accueil, catalogue des plateformes. */
export const TRAIT = [
  "alerte", "archive", "bas", "bouclier", "cadenas", "cherche", "chevron", "chutier", "ciseaux", "coche", "coller", "compte", "convertir",
  "copier", "croix", "debut", "deconnexion", "direct", "dossier", "droite", "droits", "etincelle", "exporter", "extension", "fenetre",
  "fil", "fin", "flux", "gif", "grille", "horloge", "image", "importer", "info", "interdit", "lien", "liste", "navigateur", "oeil",
  "ok", "onde", "ouvrir", "partager", "pause", "lecture", "plus", "post", "precedent", "reglages", "retour", "sablier", "son", "theme", "vertical",
  "video",
];
/** Graisse pleine : lecture, pause, et les glyphes des tuiles « espace » et « Desktop » (TuileProduit du site). */
export const PLEIN = ["lecture", "pause", "profil", "navigateur"];

const { PH, PH_PLEIN } = await import(pathToFileURL(SOURCE).href);
const manque = [...TRAIT.filter((n) => !PH[n]), ...PLEIN.filter((n) => !PH_PLEIN[n]).map((n) => `${n} (plein)`)];
if (manque.length) throw new Error(`phosphor : absentes de web/src/ui/ph/ph.ts : ${manque.join(", ")}`);

const texte = `// GÉNÉRÉ par extension/scripts/phosphor.mjs depuis web/src/ui/ph/ph.ts (le jeu du site) : ne pas modifier à la main.
// Icônes Phosphor, licence MIT, © 2023 Phosphor Icons (texte complet : assets/LICENSE-phosphor.txt dans le paquet).
// Grille 256 ; PH = graisse « bold » (trait épais dessiné plein), PH_PLEIN = graisse « fill ».
export const PH = {
${TRAIT.map((n) => `  ${n}: ${JSON.stringify(PH[n].t)},`).join("\n")}
} as const;

export const PH_PLEIN = {
${PLEIN.map((n) => `  ${n}: ${JSON.stringify(PH_PLEIN[n])},`).join("\n")}
} as const;

export type NomPh = keyof typeof PH;
export type NomPlein = keyof typeof PH_PLEIN;
`;

if (process.argv.includes("--check")) {
  if (!existsSync(SORTIE) || readFileSync(SORTIE, "utf8") !== texte) {
    console.error("phosphor : src/shared/ph.gen.ts n'est plus la copie des icônes du site (lancer node scripts/phosphor.mjs)");
    process.exit(1);
  }
} else {
  writeFileSync(SORTIE, texte);
  console.log(`ph.gen.ts : ${TRAIT.length} icônes, ${PLEIN.length} pleines, ${(texte.length / 1024).toFixed(1)} Kio`);
}
