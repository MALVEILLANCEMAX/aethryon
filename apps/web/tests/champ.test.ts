// Champ de points du pied de page (src/ui/pied/champ.ts) : la courbe de l'onde (celle relevée sur la référence), le rythme
// réglé en secondes (identique à 30 et 60 images par seconde), le sillage qui s'éteint seul, les ondes bornées, la grille.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amplitudeOnde, Champ, CHAMP, grille, rayonOnde } from "../src/ui/pied/champ.ts";

const pres = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b} (± ${e})`);

test("onde : rayon de 8 à 328 px en sortie cubique sur 2,2 s (436 px/s au départ) ; amplitude nulle au départ, au plus haut à 0,37 s, nulle à la fin", () => {
  pres(rayonOnde(0), 8, 1e-9);
  pres(rayonOnde(0.5), 180, 1);
  pres(rayonOnde(1), 276, 1);
  pres(rayonOnde(2.2), 328, 1e-9);
  pres(rayonOnde(9), 328, 1e-9);
  pres((rayonOnde(0.001) - rayonOnde(0)) / 0.001, 436, 1);
  for (let t = 0; t < 2.2; t += 0.05) assert.ok(rayonOnde(t + 0.05) > rayonOnde(t), "toujours plus large");
  pres(amplitudeOnde(0), 0, 1e-9);
  pres(amplitudeOnde(2.2 / 6), 0.6 * (5 / 6) ** 2, 1e-9);
  pres(amplitudeOnde(2.2), 0, 1e-9);
  const pic = Math.max(...Array.from({ length: 221 }, (_, i) => amplitudeOnde(i / 100)));
  pres(pic, amplitudeOnde(2.2 / 6), 0.002);
});

test("rythme réglé en secondes : à 30 ou 60 images par seconde, l'onde finit au même moment ; une image en retard compte 50 ms au plus", () => {
  const fin = (ips: number) => {
    const c = new Champ(1200, 300);
    c.toucher(600, 200);
    let t = 0;
    while (c.avancer(1 / ips)) t += 1 / ips;
    return t;
  };
  pres(fin(60), 2.2, 1 / 30);
  pres(fin(30), 2.2, 1 / 15);
  const c = new Champ(1200, 300);
  c.toucher(600, 200);
  c.avancer(3);
  pres(c.ondes[0]!.t, CHAMP.pasMax, 1e-9);
});

test("sillage : un geste laisse des tampons continus qui s'éteignent seuls ; une fois sorti, tout revient au repos", () => {
  const c = new Champ(1200, 300);
  c.bouger(200, 240);
  c.bouger(500, 240); // geste rapide : des tampons tous les ~15 px entre les deux
  const allumees = [...c.sillage].filter((v) => v > 0).length;
  assert.ok(allumees > 100, `sillage continu (${allumees} cellules)`);
  c.sortir();
  let t = 0;
  while (c.avancer(1 / 60)) t += 1 / 60;
  assert.ok(t > 1.5 && t < 2.6, `éteint en ${t.toFixed(2)} s`);
  assert.equal([...c.sillage].some((v) => v > 0), false);
  assert.ok(c.calme());
});

test("clics en rafale : au plus 16 ondes à la fois, les plus anciennes cèdent la place", () => {
  const c = new Champ(1200, 300);
  for (let i = 0; i < 40; i++) { c.toucher(30 * i, 200); c.avancer(0.01); }
  assert.equal(c.ondes.length, CHAMP.ondesMax);
  assert.equal(c.ondes.at(-1)!.x, 30 * 39);
});

test("anneau : à 0,37 s, des caractères à ~143 px du clic, pas ailleurs ; au repos, aucun ; le ciel ne s'allume jamais", () => {
  const c = new Champ(1200, 300);
  const vues0 = c.ondesVues();
  assert.equal(Array.from({ length: c.c.n }, (_, i) => c.niveau(i, vues0)).some(Boolean), false, "au repos : des points seulement");
  c.toucher(600, 250);
  for (let k = 0; k < 22; k++) c.avancer(1 / 60); // 22 images à 60 i/s = 0,367 s
  const vues = c.ondesVues();
  const allumees = Array.from({ length: c.c.n }, (_, i) => i).filter((i) => c.niveau(i, vues) > 0);
  assert.ok(allumees.length > 20, `${allumees.length} caractères`);
  for (const i of allumees) {
    const d = Math.hypot(c.c.x[i]! - 600, c.c.y[i]! - 250);
    assert.ok(Math.abs(d - vues[0]!.r) < CHAMP.onde.epaisseur * CHAMP.onde.coupe, `caractère à ${d.toFixed(0)} px, anneau à ${vues[0]!.r.toFixed(0)} px`);
    assert.ok(c.c.base[i]! > 0, "jamais dans le ciel");
  }
  pres(vues[0]!.r, 143, 2);
});

test("grille : cellules de 9,92 × 13,12 px en quinconce, la dernière rangée affleure le bas ; écran étroit : relief resserré, pas réduit", () => {
  const g = grille(1373, 316);
  pres(g.cl, 9.92, 1e-6);
  pres(g.ch, 13.12, 1e-6);
  pres(g.y[g.n - 1]!, 316 - 13.12 / 2, 1e-3);
  pres(g.x[g.colonnes]! - g.x[0]!, 9.92 / 2, 1e-3); // rangée suivante décalée d'une demi-cellule
  const vides = (l: number) => { const h = grille(l, 220); return [...h.base].filter((b) => b === 0).length / h.n; };
  assert.ok(vides(374) > 0.2 && vides(374) < 0.8, "téléphone : un vrai relief, ni vide ni plein");
});
