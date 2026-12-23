// Essai de la place d'AETHRYON pour Windows sur le site CONSTRUIT (web/dist) : tuile en tête, démonstration, liens de
// téléchargement (un seul installateur), bandeau, fenêtre des nouveautés, page SmartCut, téléphone. Aucun appel extérieur.
// Usage : node scripts/essai-windows.mjs [dossier des captures]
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
const SETUP = /^\/downloads\/premiere\/AETHRYON-Setup-3\.\d+\.\d+(-beta\.\d+)?\.exe$/;
let n = 0;
async function page({ largeur = 1440, hauteur = 900, vues = ["premiere-pro-2.0", "v3.5", "v3.6", "windows-3"], date = "2027-06-10T18:00:00+02:00", chemin = "/", langue, mobile = false } = {}) {
  const ctx = await nav.newContext({ viewport: { width: largeur, height: hauteur }, isMobile: mobile, hasTouch: mobile, locale: "fr-FR", timezoneId: "Europe/Paris" });
  await ctx.addInitScript(({ vues, langue }) => {
    localStorage.setItem("aethryon:nouveautes:vues", JSON.stringify(vues));
    localStorage.setItem("aethryon:confidentialite", JSON.stringify({ v: 1, at: new Date().toISOString(), signature: "", services: {} }));
    if (langue) localStorage.setItem("aethryon:langue", langue);
  }, { vues, langue });
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  const p = await ctx.newPage(), erreurs = [];
  p.on("pageerror", (e) => erreurs.push(String(e)));
  await p.clock.setSystemTime(new Date(date));
  await p.goto(base + chemin, { waitUntil: "load" });
  // L'application remplace le HTML statique d'un coup (main.tsx) : avant, un élément trouvé serait aussitôt détaché.
  await p.waitForFunction(() => [...document.querySelectorAll("#root > *")].some((e) => Object.keys(e).some((c) => c.startsWith("__reactFiber"))), null, { timeout: 15_000 });
  await p.waitForTimeout(300);
  return { p, fin: async (nom) => { assert.deepEqual(erreurs, []); n++; console.log("ok ·", nom); await ctx.close(); } };
}
const cliche = async (p, sel, nom) => { if (sortie) await p.locator(sel).first().screenshot({ path: join(sortie, nom + ".png") }); };
const debord = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

const essais = [
  async () => {
    const { p, fin } = await page();
    const portes = await p.locator("#applications [role=tab]").evaluateAll((l) => l.map((e) => e.dataset.porte));
    assert.deepEqual(portes, ["desktop", "extension", "premiere", "smartcut", "iphone", "discord", "tools"]);
    assert.equal(await p.locator("#porte-desktop").getAttribute("aria-selected"), "true", "Windows ouverte d'abord");
    await p.locator("#applications").scrollIntoViewIfNeeded();
    await p.waitForTimeout(4200);
    await cliche(p, "#applications", "applications");
    for (const [id, sel] of [["desktop", "[data-desktop-download]"], ["premiere", "[data-premiere-download]"], ["smartcut", "[data-smartcut-setup]"]]) {
      await p.locator(`#porte-${id}`).click();
      assert.match(await p.locator(`#panneau-${id} ${sel}`).getAttribute("href"), SETUP, id);
    }
    await fin("tuile en tête, un seul installateur pour Windows, Premiere Pro et SmartCut");
  },
  async () => {
    const { p, fin } = await page({ largeur: 390, hauteur: 844 });
    await p.locator("#applications").scrollIntoViewIfNeeded();
    await p.waitForTimeout(4200);
    assert.ok(await debord(p) <= 0, "débordement");
    await cliche(p, "#applications", "applications-390");
    await fin("téléphone : rien ne déborde");
  },
  async () => {
    const { p, fin } = await page({ vues: ["premiere-pro-2.0", "v3.5", "v3.6"] });
    await p.locator("dialog.nouveautes[open]").waitFor({ timeout: 8000 });
    assert.match(await p.locator("[data-nouveautes-telecharger]").getAttribute("href"), SETUP);
    await p.waitForFunction(() => { const i = document.querySelector(".nouveautes-fenetre"); return i?.complete && i.naturalWidth === 1120; }, null, { timeout: 10_000 });
    await p.waitForTimeout(700); // La fenêtre finit de s'ouvrir.
    await cliche(p, "dialog.nouveautes", "nouveautes");
    await p.getByRole("button", { name: "Plus tard" }).click();
    await p.waitForFunction(() => (localStorage.getItem("aethryon:nouveautes:vues") ?? "").includes("windows-3"), null, { timeout: 5000 });
    await fin("annonce : une fois, avec le téléchargement");
  },
  async () => {
    const { p, fin } = await page({ vues: ["premiere-pro-2.0", "v3.5", "v3.6"], largeur: 390, hauteur: 844, mobile: true });
    await p.locator("dialog.nouveautes[open]").waitFor({ timeout: 8000 });
    await p.waitForTimeout(700);
    const larges = await p.locator(".nouveautes-actions").evaluate((e) => [...e.children].map((x) => Math.round(x.getBoundingClientRect().width)));
    assert.equal(larges.length, 2);
    assert.equal(larges[0], larges[1], `boutons de largeurs différentes : ${larges}`);
    await cliche(p, "dialog.nouveautes", "nouveautes-390");
    await fin("annonce sur téléphone : deux boutons de la même largeur");
  },
  async () => {
    const { p, fin } = await page({ date: "2026-12-23T18:00:00+01:00" });
    const b = p.locator("[data-bandeau]");
    assert.equal(await b.getAttribute("data-bandeau"), "windows-3");
    await cliche(p, "[data-bandeau]", "bandeau-noel");
    await b.locator("[data-bandeau-lien]").click();
    await p.waitForTimeout(700);
    assert.ok(await p.locator("#panneau-desktop").isVisible());
    await fin("bandeau : mène à la tuile Windows");
  },
  async () => {
    const { p, fin } = await page({ chemin: "/smartcut" });
    assert.match(await p.locator(".sm-actions [data-smartcut-setup]").getAttribute("href"), SETUP);
    assert.match(await p.locator("#installer [data-smartcut-download]").getAttribute("href"), /AETHRYON-SmartCut-.*\.zip$/);
    await p.locator("#installer").scrollIntoViewIfNeeded();
    await p.waitForTimeout(400);
    await cliche(p, "#installer", "smartcut-installer");
    await fin("SmartCut : s'installe depuis AETHRYON, le ZIP reste");
  },
  async () => {
    const { p, fin } = await page({ chemin: "/installer" });
    const lien = p.locator("[data-installer-windows] a");
    assert.match(await lien.getAttribute("href"), SETUP);
    assert.ok(await lien.isVisible());
    await cliche(p, "main", "installer");
    await fin("page du raccourci iPhone : sur un ordinateur, l'installateur Windows (lien « Installer AETHRYON Desktop » de l'extension)");
  },
  async () => {
    const { p, fin } = await page({ chemin: "/installer", largeur: 390, hauteur: 844, mobile: true });
    assert.equal(await p.locator("[data-installer-windows]").locator("visible=true").count(), 0);
    assert.ok(await debord(p) <= 0);
    await fin("page du raccourci iPhone : rien sur un téléphone");
  },
  ...["en", "es"].map((langue) => async () => {
    const { p, fin } = await page({ langue });
    assert.match(await p.locator("#panneau-desktop").innerText(), langue === "en" ? /AETHRYON for Windows/ : /AETHRYON para Windows/);
    await fin(`${langue} : traduit`);
  }),
];
let rate = 0;
await Promise.all(essais.map(async (f) => { try { await f(); } catch (e) { rate++; console.log("ÉCHEC ·", String(e).split("\n").slice(0, 3).join(" ")); } }));
await nav.close();
serveur.close();
console.log(`${n}/${essais.length}`);
process.exit(rate ? 1 : 0);
