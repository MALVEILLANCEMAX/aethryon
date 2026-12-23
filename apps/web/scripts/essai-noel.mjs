// Essai du décor de Noël sur le site CONSTRUIT (web/dist) : dates, réglage gardé, repos, mouvement réduit, contrastes du
// bandeau dans cinq thèmes, langues, téléphone, sans JavaScript.
// Usage : node scripts/essai-noel.mjs [dossier des captures] ; SEUL=repos,dates pour restreindre.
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
const MENU = '[role="menuitemcheckbox"][data-noel-reglage]';
const lignes = [];
const ok = (t) => lignes.push("ok · " + t);

async function ouvrir({ date = "2026-12-24T20:00:00", largeur = 1440, hauteur = 900, mobile = false, calme = false, js = true, theme, langue, chemin = "/" } = {}) {
  const ctx = await nav.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, javaScriptEnabled: js, reducedMotion: calme ? "reduce" : "no-preference" });
  // Date de l'appareil décalée, horloge qui avance normalement ; compte des images demandées (mesure du repos).
  if (js) await ctx.addInitScript(([d, langue]) => {
    const ecart = new Date(d).getTime() - Date.now(), Vraie = Date;
    window.Date = class extends Vraie { constructor(...a) { if (a.length) super(...a); else super(Vraie.now() + ecart); } static now() { return Vraie.now() + ecart; } };
    const raf = window.requestAnimationFrame.bind(window); window.__images = 0;
    window.requestAnimationFrame = (f) => { window.__images++; return raf(f); };
    localStorage.setItem("aethryon:nouveautes:vues", JSON.stringify(["premiere-pro-2.0", "v3.5", "v3.6", "windows-3"]));
    localStorage.setItem("aethryon:confidentialite", JSON.stringify({ v: 1, at: new Date().toISOString(), signature: "", services: {} }));
    if (langue) localStorage.setItem("aethryon:langue", langue);
  }, [date, langue]);
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.goto(base + chemin, { waitUntil: "load" });
  await page.waitForTimeout(700);
  if (theme) { await page.locator("[data-theme-menu]").first().click(); await page.getByRole("menuitemradio", { name: theme }).click(); await page.waitForTimeout(500); }
  return { page, fin: async () => { assert.deepEqual(erreurs, []); await ctx.close(); } };
}
const saison = (p) => p.evaluate(() => document.documentElement.getAttribute("data-saison"));
const fond = (p) => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--eg-c-canvas").trim());
const cliche = (p, nom, o = {}) => (sortie ? p.screenshot({ path: join(sortie, nom + ".png"), ...o }) : null);

const essais = {
  async dates() {
    await Promise.all([["2026-11-30T23:59:00", null], ["2026-12-01T00:01:00", "noel"], ["2027-01-06T23:58:00", "noel"], ["2027-01-07T00:01:00", null], ["2027-12-24T12:00:00", null]].map(async ([date, attendu]) => {
      const { page, fin } = await ouvrir({ date });
      assert.equal(await saison(page), attendu, date);
      // Le décor se dessine après la page : attendu jusqu'à 10 s sur une machine chargée, jamais supposé prêt.
      if (attendu) await page.locator("[data-noel-neige]").first().waitFor({ state: "attached", timeout: 10_000 });
      assert.equal(await page.locator("[data-noel-neige]").count(), attendu ? 1 : 0, date);
      if (!attendu) {
        assert.equal(await fond(page), "#101113");
        assert.doesNotMatch(await page.locator("[data-bandeau]").innerText(), /sapin/);
        await page.locator("[data-theme-menu]").first().click();
        assert.equal(await page.locator("[data-noel-reglage]").count(), 0, "pas de réglage hors période");
      }
      await fin();
    }));
    ok("dates : du 1er décembre au 6 janvier compris ; avant, après et l'an prochain, le site est celui de d'habitude");
  },
  async reglage() {
    const { page, fin } = await ouvrir();
    await page.locator("[data-theme-menu]").first().click();
    const r = page.locator(MENU);
    assert.equal(await r.getAttribute("aria-checked"), "true");
    await r.click();
    assert.equal(await saison(page), "noel-coupe");
    assert.equal(await page.locator("[data-noel-neige], [data-noel-posee]").count(), 0);
    assert.equal(await fond(page), "#101113");
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(400);
    assert.equal(await saison(page), "noel-coupe", "choix gardé au rechargement");
    await page.locator("[data-theme-menu]").first().click();
    await page.locator(MENU).click();
    assert.equal(await saison(page), "noel");
    assert.equal(await page.locator("[data-noel-posee]").count(), 1);
    assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content.toLowerCase()), (await fond(page)).toLowerCase());
    await fin();
    ok("réglage « Décor de Noël » : coupé d'un clic, gardé au rechargement, remis d'un clic");
  },
  async repos() {
    const { page, fin } = await ouvrir();
    await page.waitForTimeout(15_500);
    await cliche(page, "accueil-1440");
    const c = await page.locator(".ac-champ").boundingBox();
    await cliche(page, "champ", { clip: { x: c.x - 10, y: c.y - 100, width: c.width + 20, height: c.height + 120 } });
    await page.waitForTimeout(15_000);
    const images = () => page.evaluate(() => window.__images);
    const a = await images(); await page.waitForTimeout(1500);
    assert.ok((await images()) - a <= 3, `au repos : ${(await images()) - a} images en 1,5 s`);
    assert.equal(await page.evaluate(() => document.getAnimations().filter((x) => x.playState === "running").length), 0, "aucune animation en cours");
    await page.locator(".ac-champ .ac-chouette svg").click({ position: { x: 30, y: 40 } });
    await page.waitForTimeout(1200);
    const b = await images(); await page.waitForTimeout(1000);
    assert.ok((await images()) - b > 15, "la bourrasque relance la neige");
    await cliche(page, "bourrasque-1440");
    await fin();
    ok("neige : elle s'arrête d'elle-même (0 image, 0 animation au repos) ; toucher la chouette la relance");
  },
  async calme() {
    const { page, fin } = await ouvrir({ calme: true });
    await page.waitForTimeout(2500);
    const a = await page.evaluate(() => window.__images); await page.waitForTimeout(1000);
    assert.ok((await page.evaluate(() => window.__images)) - a <= 2);
    assert.equal(await page.evaluate(() => document.getAnimations().filter((x) => x.playState === "running").length), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".no-cran--3")).opacity), "1");
    await fin();
    ok("mouvement réduit : flocons, tas et guirlande posés, rien ne bouge");
  },
  async themes() {
    for (const theme of ["Obsidian", "Ivory", "OLED", "Midnight", "Minimal"]) {
      const { page, fin } = await ouvrir({ theme });
      const pire = await page.evaluate(() => {
        const lum = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const f = lum(getComputedStyle(document.querySelector(".s-bandeau")).backgroundColor);
        return Math.min(...[".s-bandeau-long", ".s-bandeau-pastille", ".s-bandeau-lien", ".s-bandeau-fermer"].map((x) => { const t = lum(getComputedStyle(document.querySelector(x)).color); return (Math.max(t, f) + 0.05) / (Math.min(t, f) + 0.05); }));
      });
      assert.ok(pire >= 4.5, `${theme} : contraste du bandeau ${pire.toFixed(2)}`);
      if (theme !== "Obsidian") assert.notEqual(await fond(page), "#0B1613", `${theme} garde ses couleurs`);
      if (theme === "Ivory" || theme === "Midnight") { await page.waitForTimeout(3000); await cliche(page, `theme-${theme.toLowerCase()}`); }
      await fin();
    }
    ok("cinq thèmes : bandeau lisible (4,5:1 au moins) ; seul Obsidian passe à la nuit de sapin");
  },
  async telephone() {
    for (const largeur of [320, 390]) {
      const { page, fin } = await ouvrir({ largeur, hauteur: 780, mobile: true });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${largeur} : pas de défilement horizontal`);
      const b = await page.locator("[data-bandeau]").boundingBox();
      assert.ok(b.height >= 40 && b.height <= 48);
      await page.locator("[data-accueil-menu]").click();
      const r = page.locator('[role="switch"][data-noel-reglage]');
      await r.scrollIntoViewIfNeeded();
      assert.equal(await r.getAttribute("aria-checked"), "true");
      if (largeur === 390) { await page.waitForTimeout(500); await cliche(page, "panneau-390"); }
      await r.click();
      assert.equal(await saison(page), "noel-coupe");
      await fin();
    }
    ok("téléphone 320 et 390 : une ligne de bandeau, pas de débordement, réglage dans le panneau");
  },
  async langues() {
    for (const [langue, re] of [["en", /under the tree, AETHRYON for Windows/i], ["es", /bajo el árbol, AETHRYON para Windows/i], [undefined, /au pied du sapin, AETHRYON pour Windows/i]]) {
      const { page, fin } = await ouvrir({ langue });
      assert.match(await page.locator("[data-bandeau]").innerText(), re);
      assert.equal(await page.locator("[data-bandeau-lien]").getAttribute("href"), "/#porte-desktop");
      await fin();
    }
    ok("bandeau de Noël en français, anglais, espagnol");
  },
  async cadeau() {
    const config = (cadeau) => ({ googleEnabled: true, keysActive: true, signupsOpen: true, icloudUrl: null, shortcutVersion: "3.0", fallbackDownload: "/x", apiPublicUrl: "https://api.example.test", quotas: { daily: 10, maxActive: 1, maxKeys: 2 }, changelog: [], cadeau });
    const moi = { user: { id: "u", name: "Essai", email: "essai@example.test", role: "user" }, today: { used: 0, limit: 20, remaining: 20, unlimited: false, bonus: 10, resetAt: new Date(Date.now() + 3.6e6).toISOString() }, keys: { active: 0, max: 2 }, maxActive: 1 };
    const avec = async (page, cadeau, connecte) => {
      await page.route("**/api/config", (r) => r.fulfill({ json: config(cadeau) }));
      if (connecte) await page.route("**/api/me", (r) => r.fulfill({ json: moi }));
      await page.reload({ waitUntil: "load" });
    };
    const offert = { jour: "2026-12-25", conversions: 10 };
    const bouton = (p) => p.locator("[data-cadeau]");
    // Un jour ordinaire : aucune fenêtre.
    { const { page, fin } = await ouvrir(); await avec(page, null, true); await page.waitForTimeout(3500); assert.equal(await bouton(page).count(), 0, "pas de cadeau, pas de fenêtre"); await fin(); }
    for (const [largeur, connecte, langue, re] of [[1440, true, undefined, /10 conversions de plus/], [390, false, undefined, /10 conversions de plus/], [320, true, "es", /10 conversiones más/], [390, true, "en", /10 extra conversions/]]) {
      const { page, fin } = await ouvrir({ date: "2026-12-25T10:00:00", largeur, hauteur: largeur < 500 ? 640 : 900, mobile: largeur < 500, langue });
      await avec(page, offert, connecte);
      await bouton(page).waitFor({ timeout: 6000 });
      await page.waitForTimeout(600);
      const nom = `cadeau-${largeur}-${langue ?? "fr"}`;
      await cliche(page, `${nom}-ferme`);
      const avant = await page.locator(".cadeau").boundingBox();
      await bouton(page).click();
      await page.waitForTimeout(260); if (largeur === 1440) await cliche(page, `${nom}-jaillit`);
      await page.waitForTimeout(900);
      await cliche(page, `${nom}-ouvert`);
      assert.match(await page.locator("dialog[open]").innerText(), re);
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-cadeau")), "profiter", "le bouton garde le focus");
      const apres = await page.locator(".cadeau").boundingBox();
      assert.ok(Math.abs(apres.height - avant.height) <= 2, `${nom} : la fenêtre ne saute pas (${avant.height} → ${apres.height})`);
      assert.ok(apres.y >= 0 && apres.y + apres.height <= (largeur < 500 ? 640 : 900), `${nom} : tout tient à l'écran`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await bouton(page).click();
      await page.waitForTimeout(700);
      assert.equal(await page.locator("dialog[open]").count(), 0);
      assert.equal(new URL(page.url()).pathname, connecte ? "/" : "/connexion");
      await page.goto(base + "/"); await page.waitForTimeout(3000);
      assert.equal(await page.locator("dialog[open]").count(), 0, "une seule fois par jour");
      await fin();
    }
    ok("cadeau : la fenêtre suit le serveur, s'ouvre une fois, tient sur 320 px, garde le focus, trois langues");
  },
  async sansJs() {
    const { page, fin } = await ouvrir({ js: false });
    assert.equal(await page.locator(".en-noel >> visible=true").count(), 0);
    assert.match(await page.locator("[data-bandeau]").innerText(), /AETHRYON pour Windows/);
    await fin();
    ok("sans JavaScript : le site d'habitude, un seul texte dans le bandeau");
  },
};
try {
  const r = await Promise.allSettled(Object.entries(essais).filter(([nom]) => !process.env.SEUL || process.env.SEUL.split(",").includes(nom)).map(async ([nom, f]) => { try { await f(); } catch (e) { throw new Error(`${nom} : ${e.message}`); } }));
  console.log(lignes.join("\n"));
  const ko = r.filter((x) => x.status === "rejected");
  ko.forEach((x) => console.error("KO ·", x.reason.message));
  console.log(`${lignes.length} essai(s) réussi(s), ${ko.length} échec(s)`);
  process.exitCode = ko.length ? 1 : 0;
} finally { await nav.close(); serveur.close(); }
