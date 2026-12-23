// Le thème « les ailes » et la chouette pixel dans l'extension (3.10.0), dans un VRAI Chromium avec l'extension de
// développement chargée (harnais tests/browser/ui-helpers.mjs : faux service worker dans la page, vraie messagerie de
// Chrome pour les job.update ; aucune requête vers une plateforme, l'API ou le site).
//   npm run build:dev && node --test tests/browser/ailes.test.mjs      (SKIP_BUILD=1 : pas de reconstruction)
// Vérifie que les émotions suivent des états RÉELS (lien reconnu ou refusé, file, conversion, fichier prêt, erreur,
// quota atteint, étapes de l'accueil, enregistrement des réglages), que rien ne bouge en mouvement réduit, que le
// sommeil se pose et que plus rien ne change ensuite (horloge simulée de Playwright), et fait les captures à taille réelle
// (popup de 360 px, pages à 1280 et 400 px ; Obsidian et Ivory ; mouvement réduit) dans tests/out/ailes-*.png.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { DIST, OUT, axe, launch, openPage, pushJob, serious } from "./ui-helpers.mjs";
import { launch as lancerPages } from "./helpers.mjs";
import { CONSENT_VERSION } from "../support/browser.mjs";

const NOW = Date.now();
const SETTINGS = { inlineButtons: true, platforms: { youtube: true, tiktok: true, twitter: true }, defaultFmt: "mp4", quality: "1080", bitrate: 192, floatingPanel: false, panelPosition: null, notifications: false };
const ACCOUNT = { connected: true, name: "Camille Martin", email: "camille.martin@example.com", today: { used: 7, limit: 10, remaining: 3, resetAt: "2026-10-10T22:00:00.000Z" }, activeJobs: 1, tools: true };
const EPUISE = { ...ACCOUNT, today: { used: 10, limit: 10, remaining: 0, resetAt: "2026-10-10T22:00:00.000Z" } };
const YT = { platform: "youtube", kind: "video", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", id: "dQw4w9WgXcQ", title: "La nuit des chouettes — documentaire intégral en haute définition", thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg", duration: 754, currentTime: 83 };
const CONSENT = { accepted: true, version: CONSENT_VERSION, at: "2026-10-11T08:00:00.000Z" };
const job = (o = {}) => ({ key: "job_ailes0001", jobId: "c0ffee01", url: YT.url, platform: "youtube", fmt: "mp4", quality: "1080", title: YT.title, state: "queued", createdAt: NOW - 90e3, updatedAt: NOW - 1e3, ...o });
const init = (over = {}) => ({ ok: true, data: { account: ACCOUNT, detected: YT, pageHint: null, jobs: [], settings: SETTINGS, version: "3.10.0", consent: CONSENT, update: null, ...over } });
const ok = (data = null) => ({ ok: true, data });

let ext;
const captures = [];
before(async () => { ext = await launch(); });
after(async () => { await ext?.close(); });

const humeur = (page) => page.evaluate(() => document.querySelector(".p-chouette")?.dataset.humeur ?? null);
const attendre = (page, h) => page.waitForFunction((x) => document.querySelector(".p-chouette")?.dataset.humeur === x, h, { timeout: 5000 });
const dessin = (page) => page.evaluate(() => document.querySelector(".p-chouette svg")?.innerHTML ?? "");
const theme = (page, t) => page.evaluate((x) => document.documentElement.setAttribute("data-eg-theme", x), t);

/** Capture du popup à sa taille réelle (360 px de large, la hauteur de son contenu), après les fondus. */
async function capturePopup(page, nom) {
  await page.waitForTimeout(500);
  const h = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  const file = join(OUT, `ailes-${nom}.png`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 360, height: h } });
  captures.push(file);
  return file;
}
/** Capture d'une page (onglet) telle qu'on la voit : la fenêtre, en haut ou défilée jusqu'à `vers` (les ailes sont un
 *  calque fixe et la barre est collante : une capture « page entière » les placerait au mauvais endroit). */
async function capturePage(page, nom, vers = null) {
  if (vers) await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), vers);
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  const file = join(OUT, `ailes-${nom}.png`);
  await page.screenshot({ path: file });
  captures.push(file);
  return file;
}
/** Popup sans défilement, 360 px, axe sans violation sérieuse, aucune erreur de console. */
async function sain(page, errors, nom) {
  // Après un changement de thème : les transitions de couleur finissent avant la mesure des contrastes.
  await page.waitForTimeout(450);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity && a.playState !== "paused").map((a) => a.finished.catch(() => undefined))));
  const m = await page.evaluate(() => ({ w: Math.round(document.body.getBoundingClientRect().width), h: Math.round(document.body.getBoundingClientRect().height), d: document.querySelector("main").scrollHeight - document.querySelector("main").clientHeight }));
  assert.equal(m.w, 360, `${nom} : largeur`);
  assert.ok(m.h <= 600 && m.d <= 1, `${nom} : ${m.h} px, défilement ${m.d}`);
  assert.deepEqual(serious(await axe(page)), [], `${nom} : axe`);
  assert.deepEqual(errors, [], `${nom} : console`);
}

test("popup : la chouette se pose sur l'action et suit les états réels — lien reconnu, file, conversion, fichier prêt, erreur", async () => {
  const { page, errors } = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init(), "job.start": ok(job()), "account.refresh": ok(ACCOUNT) } });
  await attendre(page, "contente"); // vidéo de l'onglet reconnue
  assert.equal(await page.locator(".action[data-perchoir] > .p-chouette").count(), 1, "posée sur l'action");
  assert.equal(await page.locator(".px-chouette").count(), 1, "une seule chouette");
  assert.equal(await page.locator(".p-chouette").getAttribute("aria-hidden"), "true", "décorative");
  for (const t of ["obsidian", "ivory"]) { await theme(page, t); await capturePopup(page, `popup-video-${t}`); }
  await theme(page, "obsidian");
  await sain(page, errors, "popup-video");
  // « Télécharger » : la demande part (réfléchit), le serveur met en file (réfléchit), convertit (concentrée).
  await page.locator("[data-action=start]").click();
  await attendre(page, "reflechit");
  assert.equal(await page.locator("#hero-slot .px-activite").getAttribute("data-motif"), "souffle", "file d'attente : la grille respire");
  await pushJob(ext, job({ state: "converting", progress: 42, stage: "rendering", updatedAt: NOW + 1 }));
  await attendre(page, "concentree");
  assert.equal(await page.locator("#hero-slot .px-activite").getAttribute("data-motif"), "calcul");
  assert.equal(await page.locator("#hero-slot [role=progressbar]").getAttribute("aria-valuenow"), "42", "le pourcentage du serveur, rien d'inventé");
  for (const t of ["obsidian", "ivory"]) { await theme(page, t); await capturePopup(page, `popup-conversion-${t}`); }
  await theme(page, "obsidian");
  await sain(page, errors, "popup-conversion");
  // Le navigateur reçoit le fichier : la grille passe au flux.
  await pushJob(ext, job({ state: "downloading", progress: 60, stage: "download", updatedAt: NOW + 2 }));
  await page.waitForFunction(() => document.querySelector("#hero-slot .px-activite")?.dataset.motif === "flux");
  // Fichier écrit sur le disque, sous les yeux : la joie (et un saut : le dessin change pendant ~300 ms).
  await pushJob(ext, job({ state: "done", progress: 100, downloadId: 17, stage: "done", updatedAt: NOW + 3 }));
  await attendre(page, "joie");
  assert.equal(await page.locator("#hero-slot .px-activite").getAttribute("data-motif"), "valide");
  await capturePopup(page, "popup-pret-obsidian");
  await sain(page, errors, "popup-pret");
  await page.close();
  // Erreur réelle du serveur : la chouette est triste, la grille montre la croix.
  const e = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ jobs: [job({ state: "error", error: { code: "network", message: "Connexion au serveur interrompue. Réessaie dans un instant.", retryable: true } })] }) } });
  await attendre(e.page, "triste");
  assert.equal(await e.page.locator("#hero-slot .px-activite").getAttribute("data-motif"), "erreur");
  await capturePopup(e.page, "popup-erreur-obsidian");
  await e.page.close();
});

test("popup : aucune vidéo — la chouette sur le champ regarde ce qu'on y fait ; lien refusé : perplexe ; lien reconnu : un saut", async () => {
  const { page, errors } = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ detected: null }) } });
  await attendre(page, "neutre");
  assert.equal(await page.locator(".paste .champ[data-perchoir] > .p-chouette").count(), 1);
  for (const t of ["obsidian", "ivory"]) { await theme(page, t); await capturePopup(page, `popup-aucune-video-${t}`); }
  await theme(page, "obsidian");
  await sain(page, errors, "popup-aucune-video");
  await page.locator("#paste-url").focus();
  await attendre(page, "curieuse");
  await page.locator("#paste-url").fill("https://exemple.org/pas-une-video");
  await page.locator("[data-action=paste]").click();
  await attendre(page, "perplexe");
  await capturePopup(page, "popup-lien-refuse-obsidian");
  await page.locator("#paste-url").fill(YT.url);
  const avant = await dessin(page);
  await page.locator("[data-action=paste]").click();
  await attendre(page, "contente");
  // Le saut : pendant ~300 ms, le corps est plus haut ; puis la chouette retombe à sa place.
  const pendant = await dessin(page);
  await page.waitForTimeout(900);
  assert.notEqual(pendant, avant);
  assert.equal(await page.locator(".action[data-perchoir] > .p-chouette").count(), 1, "elle passe sur l'action");
  await page.close();
});

test("popup : chargement lent, puis service injoignable — la chouette réfléchit tant qu'il ne répond pas, puis s'attriste", async () => {
  const { page } = await openPage(ext, "popup/popup.html", { responses: { "popup.init": ["unreachable"] }, delays: {} });
  await attendre(page, "triste");
  assert.equal(await page.locator(".failure .perchoir--centre > .p-chouette").count(), 1);
  await capturePopup(page, "popup-injoignable-obsidian");
  await page.close();
  const lent = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init() }, delays: { "popup.init": 2500 } });
  await attendre(lent.page, "reflechit"); // rien pendant 400 ms, puis elle attend la réponse avec l'utilisateur
  assert.equal(await lent.page.locator(".loading [role=status]").textContent(), "Chargement…");
  await capturePopup(lent.page, "popup-chargement-obsidian");
  await attendre(lent.page, "contente");
  await lent.page.close();
});

test("popup : connexion, notice, quota atteint et compte — émotions réelles et tuiles des produits", async () => {
  let r = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ account: { connected: false } }), "auth.login": { ok: false, error: { code: "auth_cancelled", message: "Connexion annulée : la fenêtre a été fermée.", retryable: true } } }, delays: { "auth.login": 600 } });
  await attendre(r.page, "clin"); // connexion demandée, comme sur le site
  for (const t of ["obsidian", "ivory"]) { await theme(r.page, t); await capturePopup(r.page, `popup-connexion-${t}`); }
  await theme(r.page, "obsidian");
  await r.page.locator("[data-action=login]").click();
  await attendre(r.page, "reflechit"); // la fenêtre de connexion est ouverte
  await attendre(r.page, "triste"); // refus réel
  await r.page.close();
  r = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ consent: { accepted: false, version: CONSENT_VERSION }, account: { connected: false } }) } });
  await attendre(r.page, "curieuse");
  await capturePopup(r.page, "popup-notice-obsidian");
  await r.page.close();
  // Quota du jour atteint : plus de conversion avant la remise à zéro, elle dort jusque-là.
  r = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ account: EPUISE }) } });
  await attendre(r.page, "endormie");
  await r.page.waitForTimeout(1600);
  await capturePopup(r.page, "popup-quota-atteint-obsidian");
  await r.page.close();
  // Compte : liens du site avec les tuiles des produits ; pas de chouette dans cette vue.
  r = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init() } });
  await r.page.locator("#open-account").click();
  await r.page.waitForSelector(".view-title");
  assert.deepEqual(await r.page.locator(".links .tuile-produit").evaluateAll((t) => t.map((x) => x.dataset.produit)), ["web", "tools"]);
  assert.equal(await r.page.locator(".px-chouette").count(), 0, "vue du compte : pas de chouette");
  await capturePopup(r.page, "popup-compte-obsidian");
  await r.page.close();
});

test("mouvement réduit : la chouette ne bouge plus (yeux, bulle et joie restent lisibles), la grille se pose, les ailes aussi", async () => {
  const { page } = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ jobs: [job({ state: "converting", progress: 42, stage: "rendering" })] }) } }, { reducedMotion: "reduce" });
  await attendre(page, "concentree");
  const a = await dessin(page);
  await page.mouse.move(10, 10);
  await page.mouse.move(340, 500);
  await page.waitForTimeout(1400);
  assert.equal(await dessin(page), a, "ni hochement, ni regard, ni clignement");
  assert.match(a, /fill="#d4ab68"/, "la bulle « … » reste dessinée");
  await capturePopup(page, "popup-conversion-mouvement-reduit");
  await page.close();
  const w = await openPage(ext, "welcome/welcome.html", { pinned: false, responses: { "popup.init": init({ consent: { accepted: false, version: CONSENT_VERSION }, account: { connected: false } }) } }, { reducedMotion: "reduce" });
  await w.page.setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(await w.page.evaluate(() => [...document.querySelectorAll(".ac-aile")].map((x) => getComputedStyle(x).animationName)), ["none", "none"], "ailes posées d'emblée");
  await capturePage(w.page, "accueil-mouvement-reduit");
  await w.page.close();
});

test("accueil : ailes, tuile du produit ; la chouette se pose sur l'étape qui attend et passe à la suivante quand elle se fait vraiment", async () => {
  const { page, errors } = await openPage(ext, "welcome/welcome.html", {
    pinned: false,
    responses: {
      "popup.init": [init({ consent: { accepted: false, version: CONSENT_VERSION }, account: { connected: false } }), init({ account: { connected: false } }), init()],
      "consent.accept": ok({ accepted: true, version: CONSENT_VERSION, at: "2026-10-29T09:00:00.000Z" }),
      "auth.login": ok(ACCOUNT),
    },
    delays: { "auth.login": 500 },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(() => document.querySelector("#epingler > .p-chouette"));
  assert.equal(await page.locator(".ac-ailes .ac-aile").count(), 2, "deux ailes");
  assert.equal(await page.locator("#w-tuile .tuile-produit[data-produit=extension]").count(), 1);
  assert.equal(await humeur(page), "neutre");
  for (const t of ["obsidian", "ivory"]) { await theme(page, t); await capturePage(page, `accueil-1280-${t}`); }
  await theme(page, "obsidian");
  assert.deepEqual(serious(await axe(page)), []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await page.evaluate(() => window.__setPinned(true));
  await page.waitForFunction(() => document.querySelector("#donnees > .p-chouette"));
  await page.locator("[data-action=consent-accept]").click();
  await page.waitForFunction(() => document.querySelector("#connexion > .p-chouette"));
  await attendre(page, "clin"); // connexion demandée
  await page.locator("#login-area [data-action=login]").click();
  await attendre(page, "reflechit");
  await page.waitForFunction(() => document.querySelector("#w-next > .p-chouette"));
  await attendre(page, "joie"); // tout est prêt, sous les yeux
  await page.waitForTimeout(2200);
  await capturePage(page, "accueil-pret-obsidian", "#w-next");
  assert.deepEqual(errors, []);
  await page.close();
  for (const t of ["obsidian", "ivory"]) {
    const n = await openPage(ext, "welcome/welcome.html", { pinned: false, responses: { "popup.init": init({ consent: { accepted: false, version: CONSENT_VERSION }, account: { connected: false } }) } });
    await n.page.setViewportSize({ width: 400, height: 900 });
    await theme(n.page, t);
    assert.equal(await n.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "400 px : aucun défilement horizontal");
    await capturePage(n.page, `accueil-400-${t}`);
    await capturePage(n.page, `accueil-400-etape-${t}`, "#epingler");
    await n.page.close();
  }
});

test("réglages : ailes, tuiles (Desktop, extension) ; la chouette est contente pendant que « Enregistré » est affiché", async () => {
  const { page, errors } = await openPage(ext, "options/options.html", { responses: { "popup.init": init() } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(() => document.querySelector("#carte-apparence > .p-chouette"));
  assert.equal(await page.locator(".ac-ailes .ac-aile").count(), 2);
  assert.equal(await page.locator("#tuile-extension .tuile-produit").count(), 1);
  assert.equal(await humeur(page), "neutre");
  for (const t of ["obsidian", "ivory"]) { await theme(page, t); await capturePage(page, `reglages-1280-${t}`); }
  await theme(page, "obsidian");
  await page.locator('input[name="default-fmt"][value="mp3"]').check();
  await page.waitForFunction(() => /Enregistr/.test(document.querySelector("#save-status")?.textContent ?? ""));
  await attendre(page, "contente");
  await attendre(page, "neutre"); // la confirmation s'efface
  assert.deepEqual(serious(await axe(page)), []);
  assert.deepEqual(errors, []);
  await page.close();
  const n = await openPage(ext, "options/options.html", { responses: { "popup.init": init() } });
  await n.page.setViewportSize({ width: 400, height: 900 });
  assert.equal(await n.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await capturePage(n.page, "reglages-400-obsidian");
  await n.page.close();
});

test("au repos : 45 s sans geste, elle s'endort, souffle quelques fois puis se pose — ensuite plus rien ne change ; un geste la réveille", async () => {
  // Horloge simulée (Playwright) installée avant le chargement de la page : minuteries et Date.now avancent à la demande.
  const page = await ext.context.newPage();
  await page.clock.install();
  const r = await openPage(ext, "popup/popup.html", { responses: { "popup.init": init({ detected: null }) } }, { page });
  await attendre(r.page, "neutre");
  await r.page.clock.runFor(51_000);
  await attendre(r.page, "endormie");
  await r.page.clock.runFor(10_000); // douze images de 650 ms : les « z » montent, puis elle se pose
  const pose = await dessin(r.page);
  await r.page.clock.runFor(120_000);
  assert.equal(await dessin(r.page), pose, "endormie et posée : plus rien ne change (aucune boucle au repos)");
  assert.equal(await humeur(r.page), "endormie");
  await r.page.mouse.move(100, 100);
  await r.page.mouse.move(120, 140);
  await r.page.clock.runFor(100);
  await attendre(r.page, "surprise"); // réveil en sursaut
  await r.page.clock.runFor(1500);
  await attendre(r.page, "neutre");
  await r.page.close();
});

test("bouton dans la page (YouTube FABRIQUÉ, servi localement, réseau coupé) : la pilule au liseré d'or, Obsidian et Ivory", async () => {
  // Harnais des content scripts (tests/browser/helpers.mjs) : la page est un fixture servi sous le nom d'hôte, la
  // résolution DNS est coupée et toute autre requête est bloquée localement ; rien ne part vers YouTube.
  const env = await lancerPages(DIST);
  try {
    env.serve(/^https:\/\/www\.youtube\.com\/watch\?/, "youtube-watch.html");
    const page = await env.context.newPage();
    await page.goto("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const hote = page.locator("aethryon-control").first();
    await hote.waitFor({ state: "attached", timeout: 10_000 });
    await page.waitForTimeout(600);
    const boite = await hote.boundingBox();
    assert.ok(boite && boite.width > 40 && boite.height >= 32, "bouton posé dans la page");
    const zone = { x: Math.max(0, boite.x - 16), y: Math.max(0, boite.y - 12), width: Math.min(1280 - Math.max(0, boite.x - 16), boite.width + 32), height: boite.height + 24 };
    for (const t of ["obsidian", "ivory"]) {
      if (t === "ivory") {
        // Préférence d'apparence partagée (storage.sync, clé « apparence ») : le menu des pages la suit aussitôt.
        const reglages = await env.context.newPage();
        await reglages.goto(`chrome-extension://${env.extensionId}/options/options.html`);
        await reglages.locator('input[name="theme"][value="ivory"]').check();
        await reglages.waitForTimeout(400);
        await reglages.close();
        await page.waitForTimeout(600);
      }
      const file = join(OUT, `ailes-bouton-youtube-${t}.png`);
      await page.screenshot({ path: file, clip: zone });
      captures.push(file);
    }
    assert.ok(env.log.served.every((u) => u.startsWith("https://www.youtube.com/watch")), "seule la page fabriquée a été servie");
  } finally {
    await env.close();
  }
});
