// Contrôle de lisibilité et de tenue sur mobile des pages publiques, sur le site CONSTRUIT (web/dist), sans serveur de
// compte : chaque page est ouverte à chaque largeur, défilée en entier, puis mesurée.
//   - aucun défilement horizontal, aucune erreur de page ;
//   - contraste du texte : 4,5:1 (3:1 pour le grand texte), sur le fond réel ;
//   - texte courant : 12 px au moins (les démonstrations décoratives, cachées aux lecteurs d'écran, sont exclues) ;
//   - écran tactile : boutons et liens hors texte courant de 44 px de haut au moins ;
//   - accueil : aucun vide de plus de 200 px entre deux blocs visibles.
// Usage : node scripts/lisibilite.mjs [dossier des captures] ; PAGES=/,/aide et LARGEURS=390 pour restreindre.
// Sortie : une ligne par défaut, code 1 s'il y en a. Aucune requête ne quitte la machine.
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { dist, servirDist } from "./serveur-dist.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const sortie = process.argv[2];
if (sortie) mkdirSync(sortie, { recursive: true });

const TOUTES = ["/", "/outils", "/extension", "/smartcut", "/installer", "/aide", "/connexion", "/commencer", "/premium", "/conditions", "/confidentialite", "/mentions-legales"];
const PAGES = (process.env.PAGES ? process.env.PAGES.split(",") : TOUTES).filter((p) => p === "/" || existsSync(join(dist, p, "index.html")));
const LARGEURS = (process.env.LARGEURS ?? "320,360,390,430,768,1024,1440").split(",").map(Number);

const { serveur, base: BASE } = await servirDist();

/** Mesures faites dans la page. */
function mesurer({ tactile, accueil }) {
  const defauts = [];
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  // Couleurs lues par un canvas : toutes les écritures CSS (color-mix, oklab…) reviennent en RVB.
  const toile = document.createElement("canvas"); toile.width = toile.height = 1;
  const g = toile.getContext("2d", { willReadFrequently: true });
  const memo = new Map();
  const rvba = (s) => {
    if (!memo.has(s)) { g.clearRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillStyle = s; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; memo.set(s, [[d[0], d[1], d[2]], d[3] / 255]); }
    return memo.get(s);
  };
  const fondDe = (el) => {
    const pile = [];
    for (let n = el; n; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (/url\(|gradient/.test(st.backgroundImage)) return null; // fond non uni : pas de mesure sûre
      const [c, a] = rvba(st.backgroundColor);
      if (a > 0) { pile.push([c, a]); if (a >= 1) break; }
    }
    let c = rvba(getComputedStyle(document.body).backgroundColor)[0];
    for (const [f, a] of pile.reverse()) c = c.map((v, i) => f[i] * a + v * (1 - a));
    return c;
  };
  const nom = (el) => `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
  const visible = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
  const cache = (el) => el.closest("[aria-hidden='true'], [hidden], .eg-vh, .sr-only, dialog:not([open])");
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("svg") || cache(el) || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const st = getComputedStyle(el);
    const texte = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
    if (texte && /[\p{L}\p{N}]/u.test(texte) && st.clipPath === "none") {
      const px = parseFloat(st.fontSize);
      if (px < 11.9 && !/Departure/.test(st.fontFamily)) defauts.push(`petit ${px}px ${nom(el)} « ${texte.slice(0, 32)} »`);
      const f = el.closest(":disabled, [aria-disabled='true']") ? null : fondDe(el);
      if (f) {
        const [c, a] = rvba(st.color);
        const t = c.map((v, i) => v * a + f[i] * (1 - a));
        const ratio = (Math.max(lum(t), lum(f)) + 0.05) / (Math.min(lum(t), lum(f)) + 0.05);
        const grand = px >= 24 || (px >= 18.66 && Number(st.fontWeight) >= 700);
        if (ratio < (grand ? 3 : 4.5)) defauts.push(`contraste ${ratio.toFixed(2)} ${nom(el)} « ${texte.slice(0, 32)} »`);
      }
    }
    if (tactile && el.matches("a[href], button, input:not([type=hidden]), select, [role=tab], [role=switch]") && !el.matches(":disabled")) {
      const dansTexte = el.matches("a, button") && /^inline(-block)?$/.test(st.display) && el.closest("p, li, dd, td");
      if (!dansTexte && r.height < 43.5) {
        // La cible peut être agrandie par un pseudo-élément ou son étiquette : on interroge les points à 21 px du centre.
        el.scrollIntoView({ block: "center" });
        const r2 = el.getBoundingClientRect(), x = r2.left + r2.width / 2, y = r2.top + r2.height / 2;
        const touche = (yy) => { const e = document.elementFromPoint(x, yy); return !!e && (el.contains(e) || !!e.closest("label")?.contains(el)); };
        if (!(touche(y - 21) && touche(y + 21))) defauts.push(`cible ${Math.round(r.width)}×${Math.round(r.height)} ${nom(el)} « ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 28)} »`);
      }
    }
  }
  if (accueil) {
    // Vides : bandes horizontales sans texte, image ni surface, entre deux blocs.
    scrollTo(0, 0);
    const lignes = [];
    for (const el of document.querySelectorAll(".at-accueil *, .pd *")) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 4) continue;
      const plein = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || /^(svg|img|canvas|video)$/i.test(el.tagName) || (rvba(getComputedStyle(el).backgroundColor)[1] > 0.02 && r.height < 900);
      if (plein) lignes.push([r.top + scrollY, r.bottom + scrollY]);
    }
    lignes.sort((a, b) => a[0] - b[0]);
    let bas = lignes[0]?.[1] ?? 0;
    for (const [a, b] of lignes) { if (a - bas > 200) defauts.push(`vide de ${Math.round(a - bas)} px`); bas = Math.max(bas, b); }
  }
  return [...new Set(defauts)];
}

const navigateur = await chromium.launch();
let total = 0, vues = 0;
const parDefaut = new Map();
for (const largeur of LARGEURS) {
  const tactile = largeur < 1024;
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 700 ? 844 : 900 }, isMobile: tactile, hasTouch: tactile, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    localStorage.setItem("aethryon:confidentialite", JSON.stringify({ v: 1, at: new Date().toISOString(), signature: "", services: {} }));
  });
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  for (const chemin of PAGES) {
    const page = await ctx.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(String(e).slice(0, 160)));
    await page.goto(BASE + chemin, { waitUntil: "load" });
    await page.waitForTimeout(500);
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 25)); } scrollTo(0, 0); });
    await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
    const debord = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const defauts = [...(debord > 0 ? [`déborde de ${debord} px`] : []), ...erreurs.map((e) => "erreur " + e), ...await page.evaluate(mesurer, { tactile, accueil: chemin === "/" })];
    if (sortie) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: join(sortie, `${chemin === "/" ? "accueil" : chemin.slice(1)}-${largeur}.png`), fullPage: true }); }
    for (const d of defauts) { const cle = `${chemin} | ${d}`; parDefaut.set(cle, [...(parDefaut.get(cle) ?? []), largeur]); }
    total += defauts.length; vues++;
    await page.close();
  }
  await ctx.close();
}
await navigateur.close();
serveur.close();
for (const [d, l] of parDefaut) console.log(`DÉFAUT ${d} [${l.join(", ")}]`);
console.log(`${vues} pages mesurées (${PAGES.length} pages × ${LARGEURS.length} largeurs), ${parDefaut.size} défauts distincts (${total} en tout)`);
process.exit(total ? 1 : 0);
