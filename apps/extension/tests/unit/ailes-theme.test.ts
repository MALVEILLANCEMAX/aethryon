// Le thème « les ailes » dans l'extension (3.10.0) : les pixels de la capsule, les tuiles des produits, les ailes et les
// icônes Phosphor viennent du site (copies conformes ou import du fichier généré), rien ne tourne sans fin, et les
// ailes ne pèsent jamais sur le popup ni sur les content scripts.
//   node --test tests/unit/ailes-theme.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { MOTIFS_PIXELS, PIXELS, TEINTES_PIXELS } from "../../src/shared/pixels.ts";
import { PH, PH_PLEIN } from "../../src/shared/ph.gen.ts";

const EXT = join(import.meta.dirname, "..", "..");
const WEB = join(EXT, "..", "web", "src");
const lire = (p: string) => readFileSync(p, "utf8");

test("capsule : motifs, teintes, retards et géométrie des pixels = ceux du site (PixelActivity.tsx, motion.ts)", () => {
  const site = lire(join(WEB, "ui/pilule/PixelActivity.tsx"));
  const port = lire(join(EXT, "src/shared/pixels.ts"));
  const bloc = (t: string, fin: string) => {
    const a = t.indexOf("export type Motif =");
    const b = t.indexOf(fin, a);
    assert.ok(a >= 0 && b > a);
    return t.slice(a, b).trimEnd();
  };
  assert.equal(bloc(port, "// ---- Fin de la copie conforme"), bloc(site, "\nexport function PixelActivity"));
  const motion = /export const PIXELS = (\{[^}]+\}) as const;/;
  assert.equal(motion.exec(port)?.[1], motion.exec(lire(join(WEB, "ui/pilule/motion.ts")))?.[1]);
  // Neuf cellules par image ; les motifs immobiles (prêt, échec, annulé, repère) n'ont qu'une image : la boucle se gare.
  for (const [nom, m] of Object.entries(MOTIFS_PIXELS)) {
    assert.ok(m.images.length >= 1 && m.images.every((i) => i.length === 9 && i.every((v) => v >= 0 && v <= 1)), nom);
    if (["valide", "erreur", "tiret", "repere"].includes(nom)) assert.equal(m.anime, false, nom);
  }
  // Une teinte claire existe pour chaque teinte sombre (thème Ivory, Minimal) ; aucun pourcentage dans ce module.
  for (const [nom, t] of Object.entries(TEINTES_PIXELS)) assert.equal(t.sombre.length, t.clair.length, nom);
  assert.ok(PIXELS.image > 0.1 && PIXELS.tau < PIXELS.image);
  assert.doesNotMatch(port, /progress/, "les pixels ne connaissent aucune progression");
});

test("tuiles des produits : symboles, glyphes et matière = TuileProduit.tsx du site", () => {
  const site = lire(join(WEB, "ui/brand/TuileProduit.tsx"));
  const port = lire(join(EXT, "src/shared/tuiles.ts"));
  // Les tracés (symboles, piste de Premiere, reflets), les couleurs et les transformations du site sont tous repris.
  const traces = (t: string) => new Set(t.match(/"M[0-9][^"]{12,}"/g) ?? []);
  for (const d of traces(site)) assert.ok(port.includes(d), `tracé du site absent : ${d.slice(0, 40)}…`);
  const couleurs = (t: string) => new Set((t.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? []).map((c) => c.toUpperCase()));
  for (const c of couleurs(site)) assert.ok(couleurs(port).has(c), `couleur du site absente : ${c}`);
  for (const k of ["rotate(-42 32 32.5)", "rotate(42 32 32.5)", "translate(15 15) scale(0.1328125)", "translate(13.6 5.4) scale(0.575)", "translate(2.5 -0.5)"]) {
    assert.ok(site.includes(k) && port.includes(k), k);
  }
  assert.match(port, /web: "profil", desktop: "navigateur"/);
});

test("ailes : tracés importés du fichier généré du site (source unique), jamais dans le popup ni les content scripts", async () => {
  const src = lire(join(EXT, "src/shared/ailes.ts"));
  assert.match(src, /from "\.\.\/\.\.\/\.\.\/web\/src\/landing\/accueil\/ailes\.gen\.ts"/);
  const gen = lire(join(WEB, "landing/accueil/ailes.gen.ts"));
  const premier = /"s1":"(M[0-9.]+ [0-9.]+h0)/.exec(gen)?.[1];
  assert.ok(premier, "ailes.gen.ts : premier point");
  const paquet = async (entree: string) => (await build({ entryPoints: [join(EXT, entree)], bundle: true, write: false, format: "iife", target: "chrome140", logLevel: "silent",
    define: { __AETHRYON_TARGET__: '"prod"', __RELEASE_STATUS__: '""', __API_BASE__: '"https://api.aethryon.fr/media"', __SITE_BASE__: '"https://aethryon.fr"', __UPDATE_URL__: '"https://aethryon.fr/downloads/extension/latest.json"', __VERSION__: '"0.0.0"' } })).outputFiles[0]!.text;
  assert.ok((await paquet("src/welcome/welcome.ts")).includes(premier), "accueil : les ailes y sont");
  assert.ok((await paquet("src/options/options.ts")).includes(premier), "réglages : les ailes y sont");
  for (const e of ["src/popup/popup.ts", "src/content/youtube.ts"]) assert.ok(!(await paquet(e)).includes(premier), `${e} : aucune aile`);
});

test("icônes : le sous-ensemble Phosphor est la copie exacte du jeu du site ; la licence MIT part dans le paquet", () => {
  execFileSync(process.execPath, [join(EXT, "scripts/phosphor.mjs"), "--check"], { stdio: "pipe" });
  assert.ok(Object.keys(PH).length >= 50 && Object.keys(PH_PLEIN).length >= 4);
  for (const d of [...Object.values(PH), ...Object.values(PH_PLEIN)]) assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/);
  assert.match(lire(join(EXT, "scripts/build.mjs")), /LICENSE-phosphor\.txt/);
  assert.match(lire(join(WEB, "ui/ph/LICENSE-phosphor.txt")), /MIT License/);
});

test("rien ne tourne sans fin : ni la chouette, ni la capsule, ni les ailes, ni les tuiles (CSS et script)", () => {
  const css = lire(join(EXT, "src/shared/extension.css"));
  const ailes = css.slice(css.indexOf("3.10.0 — le thème « les ailes »"));
  assert.doesNotMatch(ailes, /infinite/, "aucune animation CSS sans fin dans le thème 3.10.0");
  assert.match(ailes, /ac-respire 9s ease-in-out 1\.1s 2/, "les ailes respirent deux fois, puis se posent");
  const chouette = lire(join(EXT, "src/shared/chouette-pixel.ts"));
  assert.doesNotMatch(chouette, /@keyframes|\.animate\(|style\.animation/, "la chouette ne bouge que par courtes séquences JS");
  assert.match(chouette, /SOMMEIL_IMAGES = 12/, "le sommeil se pose après quelques souffles");
  const pixels = lire(join(EXT, "src/shared/pixels.ts"));
  assert.match(pixels, /la boucle se gare/);
  // Aucune règle des feuilles des pages ne fait bouger la chouette, son perchoir, la capsule ou une tuile par CSS.
  for (const page of ["popup", "options", "welcome"]) {
    const sansCommentaires = lire(join(EXT, `src/${page}/${page}.css`)).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, sel, corps] of sansCommentaires.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/chouette|perchoir|cp-pixels|px-activite|tuile-produit/.test(sel!)) assert.doesNotMatch(corps!, /animation/, `${page} : ${sel!.trim()}`);
    }
  }
});
