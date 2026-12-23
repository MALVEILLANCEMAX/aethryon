// La chouette pixel de l'extension (3.10.0) : MÊMES dessins que celle du site (le bloc des données et des tracés est une
// copie conforme de web/src/landing/accueil/ChouettePixel.tsx), mêmes règles d'émotion, et le dessin de chaque instant
// (pur : aucun DOM ici ; le composant est essayé dans Chromium par tests/browser/ailes.test.mjs).
//   node --test tests/unit/chouette-pixel.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COULEURS_CHOUETTE, HUMEURS_LISTE, effectiveDe, fusion, points, type Humeur, type Instant } from "../../src/shared/chouette-pixel.ts";

const EXT = join(import.meta.dirname, "..", "..");
const SITE = join(EXT, "..", "web", "src", "landing", "accueil", "ChouettePixel.tsx");
const PORT = join(EXT, "src", "shared", "chouette-pixel.ts");

/** Du début de « const COULEURS » à la fin de etincelles() (la ligne qui ouvre le bloc suivant est exclue). */
function bloc(texte: string, fin: string): string {
  const a = texte.indexOf("const COULEURS: Record<string, string> = {");
  const b = texte.indexOf(fin, a);
  assert.ok(a >= 0 && b > a, `bloc introuvable (fin : ${fin})`);
  return texte.slice(a, b).trimEnd();
}

/** Le décor de Noël (2026-12-23) n'existe que sur le site : ses quatre morceaux, et eux seuls, ne sont pas recopiés ici. */
function sansNoel(texte: string): string {
  for (const morceau of [
    /^  N: "#c8402f", n: "#96291f", \/\/ bonnet de Noël.*\n/m,
    / \| "cadeau"(?=;$)/m,
    /^\/\/ Bonnet de Noël [\s\S]*?^\]\.flatMap\(.*\n\n?/m,
    /^    case "cadeau": .*\n/m,
  ]) {
    assert.equal(texte.match(new RegExp(morceau.source, "gm"))?.length, 1, `décor de Noël : ${morceau} attendu une fois`);
    texte = texte.replace(morceau, "");
  }
  return texte;
}

test("mêmes dessins que le site : couleurs, moitié gauche, ailes, yeux, émotions, cadences, sourcils, bulles, étincelles", () => {
  const site = sansNoel(bloc(readFileSync(SITE, "utf8"), "/** Rectangles fusionnés par rangée et par couleur"));
  const port = bloc(readFileSync(PORT, "utf8"), "// ---- Fin de la copie conforme");
  assert.equal(port, site, "src/shared/chouette-pixel.ts : le bloc recopié s'écarte de ChouettePixel.tsx du site");
  // Le type des émotions est le même (onze, dans le même ordre).
  const type = (t: string) => /export type Humeur = ([^;]+);/.exec(t)?.[1];
  assert.equal(type(readFileSync(PORT, "utf8")), type(readFileSync(SITE, "utf8")));
  assert.deepEqual(HUMEURS_LISTE, ["neutre", "curieuse", "contente", "joie", "surprise", "reflechit", "concentree", "triste", "perplexe", "clin", "endormie"]);
});

const base = (o: Partial<Instant> = {}): Instant => ({
  humeur: "neutre", reaction: null, dort: false, survol: false, cligne: false, haut: 0, aile: 0, suivi: [0, 0], coup: null, f: 0, calme: false, ...o,
});
const a = (px: [number, number, string][], x: number, y: number) => px.filter(([X, Y]) => X === x && Y === y).map(([, , c]) => c);
const couleurs = (px: [number, number, string][]) => new Set(px.map(([, , c]) => c));

test("émotion montrée : réaction, sinon sommeil, sinon sourire au survol d'une chouette au repos, sinon celle de la page", () => {
  assert.equal(effectiveDe({ humeur: "neutre", reaction: null, dort: false, survol: true }), "contente");
  assert.equal(effectiveDe({ humeur: "curieuse", reaction: null, dort: false, survol: true }), "contente");
  assert.equal(effectiveDe({ humeur: "concentree", reaction: null, dort: false, survol: true }), "concentree", "pendant la conversion, le survol ne change rien");
  assert.equal(effectiveDe({ humeur: "neutre", reaction: null, dort: true, survol: false }), "endormie");
  assert.equal(effectiveDe({ humeur: "neutre", reaction: "surprise", dort: true, survol: true }), "surprise");
});

test("chaque émotion : un dessin net (couleurs connues), symétrique au repos, dans les marges des bulles et des étincelles", () => {
  for (const h of HUMEURS_LISTE) {
    for (const calme of [false, true]) {
      const px = points(base({ humeur: h, calme }));
      assert.ok(px.length > 200, `${h} : ${px.length} points`);
      for (const [x, y, c] of px) {
        assert.ok(COULEURS_CHOUETTE[c], `${h} : couleur inconnue ${c}`);
        assert.ok(x >= -6 && x <= 33 && y >= -12 && y <= 20, `${h} : point hors cadre (${x}, ${y})`);
      }
    }
  }
  // Neutre, regard droit : le corps est le miroir exact de lui-même (bec mis à part).
  const n = points(base());
  for (const [x, y, c] of n.filter(([, y]) => y >= 13)) assert.ok(n.some(([X, Y, C]) => X === 19 - x && Y === y && C === c), `miroir (${x}, ${y}, ${c})`);
  // Les pattes dorées posées sur le bord du champ (rangée 19), le bec bicolore.
  assert.deepEqual(a(n, 6, 19), ["G"]);
  assert.deepEqual(a(n, 13, 19), ["G"]);
  assert.ok(a(n, 9, 9).includes("O") && a(n, 10, 9).includes("D"), "bec : clair à gauche, sombre à droite");
});

test("yeux et bulles selon l'émotion (dessins du site)", () => {
  // Neutre : l'œil ouvert, son reflet en (5, 8) ; les yeux suivent le pointeur d'un point.
  assert.ok(a(points(base()), 5, 8).at(-1) === "W");
  assert.ok(a(points(base({ suivi: [1, 0] })), 6, 8).at(-1) === "W", "regard vers la droite");
  assert.ok(a(points(base({ humeur: "contente", suivi: [1, 0] })), 6, 8).at(-1) !== "W", "seule la chouette neutre suit le pointeur");
  // Cligne : paupière « k » sur la rangée 8.
  assert.ok(a(points(base({ cligne: true })), 4, 8).includes("k"));
  assert.ok(!a(points(base({ humeur: "joie", cligne: true })), 4, 8).includes("k"), "la joie ne cligne pas");
  // Joie : joues, cœur (H) à droite de la tête, étincelles (Y) seulement si le mouvement est permis.
  const joie = points(base({ humeur: "joie" }));
  assert.ok(couleurs(joie).has("R") && couleurs(joie).has("H") && couleurs(joie).has("Y"));
  assert.ok(!couleurs(points(base({ humeur: "joie", calme: true }))).has("Y"), "mouvement réduit : pas d'étincelles");
  // Surprise « ! », perplexe « ? » (œil fendu et œil rond), réfléchit « … » (un, deux, trois points ; trois au calme).
  assert.ok(a(points(base({ humeur: "surprise" })), 21, -2).includes("O"));
  const perplexe = points(base({ humeur: "perplexe" }));
  assert.ok(a(perplexe, 23, -1).includes("O") && a(perplexe, 22, 2).includes("O"));
  const dots = (i: Partial<Instant>) => points(base({ humeur: "reflechit", ...i })).filter(([x, y, c]) => c === "O" && x >= 21).length;
  assert.equal(dots({ f: 0 }), 1);
  assert.equal(dots({ f: 1 }), 2);
  assert.equal(dots({ f: 2 }), 3);
  assert.equal(dots({ calme: true }), 3);
  // Triste : sourcils, une larme qui tombe deux fois puis plus rien ; au calme, la larme reste posée.
  assert.deepEqual(a(points(base({ humeur: "triste", f: 0 })), 2, 10).at(-1), "T");
  assert.deepEqual(a(points(base({ humeur: "triste", f: 2 })), 2, 12).at(-1), "T");
  assert.ok(!couleurs(points(base({ humeur: "triste", f: 20 }))).has("T"), "après deux gouttes, plus de larme");
  assert.ok(couleurs(points(base({ humeur: "triste", f: 20, calme: true }))).has("T"));
  // Endormie : un, deux, trois « z » ; posée (fin des souffles, propre à l'extension) ou au calme : les trois.
  const z = (i: Partial<Instant>) => points(base({ humeur: "endormie", ...i })).filter(([x, , c]) => c === "C" && x >= 21).length;
  assert.ok(z({ f: 0 }) < z({ f: 1 }) && z({ f: 1 }) < z({ f: 2 }));
  assert.equal(z({ pose: true, f: 12 }), z({ f: 2 }));
  assert.equal(z({ calme: true }), z({ f: 2 }));
});

test("gestes : saut (tout le corps et la bulle montent), battement (ailes levées), hochement de tête pendant la concentration", () => {
  const repos = points(base({ humeur: "surprise" }));
  const saut = points(base({ humeur: "surprise", haut: -3 }));
  assert.equal(saut.length, repos.length);
  assert.ok(saut.every(([x, y, c], i) => x === repos[i]![0] && y === repos[i]![1] - 3 && c === repos[i]![2]));
  const aile = points(base({ aile: 1 }));
  assert.ok(a(aile, 0, 12).includes("w") && !a(points(base()), 0, 12).includes("w"), "aile gauche levée d'un point en diagonale");
  // Le reflet de l'œil (5, 8) descend en (5, 9) à l'image 2 du hochement ; au calme, il ne bouge pas.
  const reflet = (i: Partial<Instant>) => a(points(base({ humeur: "concentree", ...i })), 5, 9).at(-1);
  assert.equal(reflet({ f: 0 }), "E");
  assert.equal(reflet({ f: 2 }), "W", "image 2 : la tête descend d'un point");
  assert.equal(reflet({ f: 2, calme: true }), "E", "au calme : immobile");
});

test("rectangles fusionnés : par rangée et par couleur, l'ordre de peinture gardé (le calque du dessus reste après)", () => {
  const runs = fusion([[3, 1, "I"], [4, 1, "I"], [5, 1, "I"], [4, 1, "E"], [0, 0, "C"], [1, 0, "C"]]);
  assert.deepEqual(runs, [{ x: 0, y: 0, w: 2, c: "C" }, { x: 3, y: 1, w: 2, c: "I" }, { x: 4, y: 1, w: 1, c: "E" }, { x: 5, y: 1, w: 1, c: "I" }]);
  // Tout dessin fusionné couvre exactement les mêmes cases que ses points.
  for (const h of ["neutre", "joie", "triste", "endormie"] as Humeur[]) {
    const px = points(base({ humeur: h }));
    const cases = new Set(px.map(([x, y]) => `${x},${y}`));
    const couvertes = new Set(fusion(px).flatMap((r) => Array.from({ length: r.w }, (_, i) => `${r.x + i},${r.y}`)));
    assert.deepEqual([...couvertes].sort(), [...cases].sort(), h);
  }
});
