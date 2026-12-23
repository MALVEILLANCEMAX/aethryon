// Essai cliqué de l'accueil CONSTRUIT (web/dist) : grille bento, « Avant, après », comparatif allégé, encart cookies,
// trois langues, lecture sans JavaScript. Usage : node scripts/essai-accueil.mjs [dossier des captures]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { servirDist } from "./serveur-dist.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const sortie = process.argv[2];
if (sortie) mkdirSync(sortie, { recursive: true });
const { serveur, base } = await servirDist();
const nav = await chromium.launch();
let n = 0;
const ok = (t) => { n++; console.log("ok ·", t); };

async function ouvrir({ largeur = 1440, hauteur = 900, mobile = false, cookie = true, js = true, calme = false } = {}) {
  const ctx = await nav.newContext({ viewport: { width: largeur, height: hauteur }, isMobile: mobile, hasTouch: mobile, javaScriptEnabled: js, reducedMotion: calme ? "reduce" : "no-preference" });
  if (js) await ctx.addInitScript(() => localStorage.setItem("aethryon:nouveautes:vues", JSON.stringify(["premiere-pro-2.0", "v3.5", "v3.6", "windows-3"])));
  if (js && cookie) await ctx.addInitScript(() => localStorage.setItem("aethryon:confidentialite", JSON.stringify({ v: 1, at: new Date().toISOString(), signature: "", services: {} })));
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.goto(base + "/", { waitUntil: "load" });
  await page.waitForTimeout(500);
  if (js) await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  return { ctx, page, fin: async () => { assert.deepEqual(erreurs, []); await ctx.close(); } };
}
const cliche = async (page, sel, nom) => { if (sortie) await page.locator(sel).screenshot({ path: join(sortie, nom + ".png") }); };

for (const [largeur, mobile] of [[1440, false], [390, true]]) {
  const { page, fin } = await ouvrir({ largeur, mobile, hauteur: mobile ? 844 : 900 });

  // Grille : sept tuiles, AETHRYON pour Windows en tête et ouvert d'emblée ; la scène suit la tuile, au clic et au clavier.
  assert.equal(await page.locator('#applications [role="tab"]').count(), 7);
  assert.equal(await page.locator('#applications [role="tab"]').first().getAttribute("id"), "porte-desktop");
  assert.equal(await page.locator("#panneau-desktop").isVisible(), true);
  await page.locator("#porte-smartcut").click();
  assert.equal(await page.locator("#panneau-smartcut").isVisible(), true);
  assert.equal(await page.locator("#panneau-extension").isVisible(), false);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#porte-iphone").getAttribute("aria-selected"), "true");
  await page.waitForTimeout(3600);
  if (!mobile) {
    const [t, s] = await Promise.all([page.locator(".ap-index").boundingBox(), page.locator(".ap-scene").boundingBox()]);
    assert.ok(Math.abs(t.height - s.height) < 2, `tuiles ${t.height} et scène ${s.height} de même hauteur`);
  }
  await cliche(page, "#applications", `applications-${largeur}`);
  ok(`${largeur} : sept tuiles, scène au clic et au clavier`);

  // Avant, après : le curseur coupe les silences un par un ; la fin est celle du moteur.
  const aa = page.locator("[data-avant-apres]");
  const curseur = aa.locator('input[type="range"]');
  const duree = () => aa.locator(".aa-duree b").innerText();
  await aa.scrollIntoViewIfNeeded();
  assert.equal(await duree(), "0:40");
  await cliche(page, "[data-avant-apres]", `avant-${largeur}`);
  await curseur.fill("500");
  assert.equal(await aa.locator("[data-coupes]").getAttribute("data-coupes"), "7");
  assert.match(await curseur.getAttribute("aria-valuetext"), /^7 silences retirés sur 15, 0:3\d$/);
  await cliche(page, "[data-avant-apres]", `pendant-${largeur}`);
  await curseur.fill("0");
  await aa.locator("button.ac-bouton").click();
  await page.waitForTimeout(3200);
  assert.deepEqual([await duree(), await aa.locator("[data-coupes]").getAttribute("data-coupes"), await curseur.inputValue()], ["0:33", "15", "1000"]);
  await cliche(page, "[data-avant-apres]", `apres-${largeur}`);
  assert.deepEqual(await aa.locator('[style]:not([style=""])').evaluateAll((l) => l.map((e) => e.outerHTML.slice(0, 200))), [], "aucun style en ligne (CSP)");
  ok(`${largeur} : curseur 0:40 → 0:33, 15 coupes, bouton et clavier`);

  // Comparatif : l'essentiel, puis tout ; au téléphone, un concurrent à la fois et aucun défilement de côté.
  const g = page.locator('.cmp-groupe:has([data-comparatif="telecharger"])');
  assert.equal(await g.locator('[data-ligne="ou"]').isVisible(), false);
  assert.ok((await g.locator('[data-ligne="gif"] [data-produit="4k-video-downloader-plus"]').innerText()).includes("Avec un autre outil"), "une nuance reste écrite");
  await cliche(page, "#comparatif", `comparatif-${largeur}`);
  await g.locator("[data-comparatif-tout]").click();
  assert.equal(await g.locator('[data-ligne="ou"]').isVisible(), true);
  await g.locator("[data-comparatif-tout]").click();
  if (mobile) {
    assert.equal(await g.locator("thead th").evaluateAll((l) => l.filter((e) => e.checkVisibility()).length), 2);
    assert.ok(await g.locator(".cmp-defile").evaluate((e) => e.scrollWidth <= e.clientWidth), "aucun défilement de côté");
    await g.locator(".cmp-face button", { hasText: "YouTube" }).click();
    assert.equal(await g.locator('thead [data-produit="youtube-premium"]').isVisible(), true);
    assert.equal(await g.locator('thead [data-produit="stacher7"]').isVisible(), false);
  } else assert.equal(await g.locator(".cmp-face").isVisible(), false);
  ok(`${largeur} : comparatif allégé, nuances gardées, « Tout comparer »`);
  await fin();
}

{ // Langues : aucun texte resté en français dans les nouveaux blocs.
  const { page, fin } = await ouvrir();
  for (const [l, titre, compte] of [["en", "Cut the silences, keep the rest", "15 silences found"], ["es", "Corta los silencios, conserva el resto", "15 silencios detectados"]]) {
    await page.locator("[data-langue-bouton]").click();
    await page.locator(`[data-langue="${l}"]`).click();
    assert.equal(await page.locator("#t-aa").innerText(), titre);
    assert.equal(await page.locator("[data-coupes]").innerText(), compte);
  }
  ok("anglais et espagnol");
  await fin();
}

{ // Mouvement réduit : le bouton pose le résultat d'emblée.
  const { page, fin } = await ouvrir({ calme: true });
  await page.locator("[data-avant-apres] button.ac-bouton").click();
  assert.equal(await page.locator(".aa-duree b").innerText(), "0:33");
  ok("mouvement réduit : résultat immédiat");
  await fin();
}

for (const [largeur, max] of [[1440, 170], [390, 170]]) { // Encart cookies : petit, et il se ferme.
  const { page, fin } = await ouvrir({ largeur, mobile: largeur < 700, hauteur: largeur < 700 ? 844 : 900, cookie: false });
  const c = page.locator("[data-cookie-panel]");
  await c.waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(1800);
  const b = await c.boundingBox();
  assert.ok(b.height <= max, `encart de ${Math.round(b.height)} px`);
  if (sortie) await page.screenshot({ path: join(sortie, `cookies-${largeur}.png`) });
  await c.locator('[data-cookie="ok"]').click();
  await c.waitFor({ state: "detached" });
  ok(`${largeur} : encart cookies de ${Math.round(b.width)} × ${Math.round(b.height)} px, fermé d'un clic`);
  await fin();
}

{ // Sans JavaScript : tout est lisible, aucun contrôle mort.
  const { page, fin } = await ouvrir({ js: false });
  assert.equal(await page.locator('[data-ligne="ou"]').first().isVisible(), true, "comparatif entier");
  assert.equal(await page.locator('[data-avant-apres] input').isVisible(), false);
  assert.equal(await page.locator("[data-comparatif-tout]").isVisible(), false);
  assert.match(await page.locator(".aa-note").innerText(), /0:40 avant, 0:33 après/);
  ok("sans JavaScript : comparatif entier, durées écrites, aucun bouton inutile");
  await fin();
}

for (const [largeur, mobile] of [[1440, false], [390, true]]) { // Fenêtre des nouveautés (AETHRYON pour Windows), puis page SmartCut et sa vidéo.
  const { page, fin } = await ouvrir({ largeur, mobile, hauteur: mobile ? 844 : 900 });
  assert.equal(await page.locator("[data-bandeau-lien]").getAttribute("href"), "/#porte-desktop");
  const demandes = [];
  page.on("request", (r) => { if (/\.mp4/.test(r.url())) demandes.push(new URL(r.url()).pathname); });
  await page.locator("footer [data-ouvrir-nouveautes]").click();
  const fenetre = page.locator("dialog[data-nouveautes][open]");
  await fenetre.waitFor();
  await page.waitForTimeout(500);
  assert.match(await fenetre.innerText(), /AETHRYON pour Windows/);
  assert.match(await fenetre.locator('a[href*="/downloads/"]').getAttribute("href"), /AETHRYON-Setup-3\.0\.0-beta\.1\.exe$/);
  assert.ok(await fenetre.locator("img").evaluateAll((l) => l.every((i) => i.naturalWidth > 0)), "image de l'application chargée");
  if (sortie) await page.screenshot({ path: join(sortie, `nouveautes-${largeur}.png`) });
  await page.keyboard.press("Escape");
  await fenetre.waitFor({ state: "detached" }).catch(() => fenetre.waitFor({ state: "hidden" }));

  await page.goto(base + "/smartcut", { waitUntil: "load" });
  await page.locator(".sm h1").waitFor();
  assert.equal(await page.locator(".sm h1").innerText(), "Coupe les silences, garde la main");
  assert.deepEqual(demandes, [], "rien n'est téléchargé avant la lecture");
  const v = page.locator(".sm video");
  await v.evaluate((e) => { e.muted = true; });
  await page.locator(".sm .vn-lire").click();
  const lue = await v.evaluate(async (e) => { await new Promise((r) => setTimeout(r, 900)); const x = [e.duration, e.currentTime > 0.1 && e.controls, e.videoWidth]; e.pause(); return x; });
  assert.deepEqual([Math.round(lue[0]), lue[1], lue[2]], [29, true, mobile ? 1280 : 1920]);
  assert.match(await page.locator("[data-smartcut-setup]").getAttribute("href"), /AETHRYON-Setup-3\.0\.0-beta\.1\.exe$/);
  assert.match(await page.locator("[data-smartcut-download]").getAttribute("href"), /SmartCut-0\.5\.0-beta\.zip$/);
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); });
  await page.waitForTimeout(400);
  assert.deepEqual(await page.locator(".sm img").evaluateAll((l) => l.map((i) => i.naturalWidth)), [760, 760, 760]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  if (sortie) await page.screenshot({ path: join(sortie, `smartcut-${largeur}.png`), fullPage: true });
  ok(`${largeur} : nouveautés de Windows, vidéo lue sur la page SmartCut (${lue[2]} px de large), page complète`);
  await fin();
}

await nav.close();
serveur.close();
console.log(`${n} essais de l'accueil réussis`);
