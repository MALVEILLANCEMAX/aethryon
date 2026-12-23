// Parcours et captures d'AETHRYON Setup (Chromium, Playwright, 360 × 440) avec la maquette de l'API Tauri, nourrie par
// le vrai moteur (e2e/donnees, produites par `cargo run --example instantanes`). Chaque scénario vérifie aussi ce que la
// page demande au moteur. Usage : npm run build && node e2e/captures.mjs — variables : PLAYWRIGHT_CORE, SORTIE.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const ici = dirname(fileURLToPath(import.meta.url));
const dist = join(dirname(ici), "dist");
const sortie = process.env.SORTIE || join(ici, "captures");
mkdirSync(sortie, { recursive: true });
const lire = (n) => JSON.parse(readFileSync(join(ici, "donnees", `${n}.json`), "utf8"));
const maquette = readFileSync(join(ici, "maquette-setup.js"), "utf8");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };
const serveur = createServer((req, res) => {
  const p = decodeURIComponent((req.url || "/").split("?")[0]);
  const f = join(dist, p === "/" ? "index.html" : p);
  if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
}).listen(0);
const navigateur = await pw.chromium.launch();
const problemes = [];
let faits = 0;

const ETE = "2027-06-10T18:00:00+02:00", HIVER = "2026-12-23T18:00:00+01:00";
const essais = [];
/** Un scénario : `gestes(clic, page)`, puis le texte attendu à l'écran et les appels attendus. */
const scenario = (nom, donnees, attendu) => essais.push([nom, donnees, attendu]);

async function jouer(nom, donnees, { gestes = async () => {}, texte, appels = [], date = ETE, echelle = 1, apres = null }) {
  const ctx = await navigateur.newContext({ viewport: { width: 360, height: 440 }, deviceScaleFactor: echelle, timezoneId: "Europe/Paris", locale: "fr-FR", colorScheme: "dark" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  const soucis = [];
  p.on("pageerror", (e) => soucis.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") soucis.push(m.text()); });
  await p.clock.setFixedTime(new Date(date));
  await p.addInitScript(`window.__SCENARIO__ = ${JSON.stringify(donnees)};\n${maquette}`);
  await p.goto(`http://127.0.0.1:${serveur.address().port}/`);
  await p.waitForFunction(() => window.__PRET__ === true);
  try {
    await gestes((t) => p.getByRole("button", { name: t, exact: true }).click(), p);
    await p.getByText(texte).first().waitFor();
    if (apres) await apres(p);
  } catch (e) {
    soucis.push(`« ${texte} » absent (${String(e).split("\n")[0]})`);
  }
  await p.waitForTimeout(450);
  await p.screenshot({ path: join(sortie, `${nom}.png`) });
  const vus = (await p.evaluate(() => window.__APPELS__)).map((a) => a.filter((x) => typeof x !== "object").join(" "));
  if (JSON.stringify(vus) !== JSON.stringify(appels)) soucis.push(`appels : ${JSON.stringify(vus)} au lieu de ${JSON.stringify(appels)}`);
  // Rien ne sort de la fenêtre : textes, boutons, interrupteurs.
  soucis.push(...await p.evaluate(() => [...document.querySelectorAll("button, h1, h2, p, .jauge, .petite-ligne > span")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width && (r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || r.top < -0.5);
  }).map((e) => `déborde : « ${(e.textContent || e.ariaLabel || "").slice(0, 40)} »`)));
  faits += 1;
  if (soucis.length) problemes.push(nom);
  console.log(`${soucis.length ? "PROBLÈME" : "ok      "} ${nom}${soucis.length ? " : " + soucis.join(" | ") : ""}`);
  await ctx.close();
}

const installation = lire("etat-installation");
const maintenance = lire("etat-maintenance");
const directe = lire("etat-maj-directe");
const maj = lire("mise-a-jour");
const echecMaj = lire("echec-mise-a-jour");
const copie = (liste) => liste.findIndex((a) => a.courante === 1 && a.etapes[1].fait > a.etapes[1].total * 0.35);
const dossier = (clic, p) => p.getByRole("button", { name: /Changer le dossier/ }).click();

scenario("01-accueil", { etat: installation }, { texte: "Téléchargements › AETHRYON" });
scenario("01-accueil-noel", { etat: installation }, { texte: "Téléchargements › AETHRYON", date: HIVER });
scenario("01-accueil-125", { etat: installation }, { texte: "Téléchargements › AETHRYON", echelle: 1.25 });
scenario("01-accueil-150", { etat: installation }, { texte: "Téléchargements › AETHRYON", echelle: 1.5, date: HIVER });
scenario("01b-dossier-choisi", { etat: installation }, { gestes: dossier, texte: "Disque D › Médias", appels: ["choisirDossier"] });
scenario("01c-premiere-introuvable", { etat: lire("etat-introuvable") }, { texte: "Ouvrir avec Windows" });
scenario("01d-ancienne-beta", { etat: lire("etat-ancienne-beta") }, { texte: "Ouvrir avec Windows" });
const avancements = lire("installation");
scenario("02-installation", { etat: installation, avancements, pause: copie(avancements) }, { gestes: (clic) => clic("Installer"), texte: "Installation", appels: ["lancer installer"] });
scenario("02b-installe", { etat: installation, avancements }, { gestes: (clic) => clic("Installer"), texte: "AETHRYON s'ouvre", appels: ["lancer installer"] });
scenario("02c-installation-echec", { etat: installation, avancements: lire("echec") }, { gestes: (clic) => clic("Installer"), texte: "Installation ratée", appels: ["lancer installer"] });
scenario("02d-ouverture-trop-longue", { etat: installation, avancements }, { gestes: async (clic, p) => { await clic("Installer"); await p.getByText("AETHRYON s'ouvre").waitFor(); await p.getByRole("button", { name: "Ouvrir AETHRYON" }).click({ timeout: 11_000 }); }, texte: "C'est prêt", appels: ["lancer installer", "ouvrir aethryon"] });
// --mettre-a-jour : la page ne lance rien, elle montre.
scenario("03-maj-directe", { etat: directe, avancements: maj, pause: copie(maj) }, { texte: "Installation" });
scenario("03-maj-directe-noel", { etat: directe, avancements: maj, pause: copie(maj) }, { texte: "Installation", date: HIVER });
scenario("03b-maj-directe-finie", { etat: directe, avancements: maj }, { texte: "C'est à jour" });
scenario("03c-maj-page-en-retard", { etat: { ...directe, avancement: maj[maj.length - 1] }, avancements: [] }, { texte: "C'est à jour" });
scenario("03d-maj-echec", { etat: directe, avancements: echecMaj }, { texte: "Tout a été remis comme avant." });
scenario("03e-maj-echec-reessayer", { etat: directe, avancements: echecMaj }, { gestes: (clic) => clic("Réessayer"), texte: "Mise à jour ratée", appels: ["lancer mettreAJour"] });
scenario("03f-maj-echec-ouvrir", { etat: directe, avancements: echecMaj }, { gestes: (clic) => clic("Ouvrir AETHRYON"), texte: "Mise à jour ratée", appels: ["ouvrir aethryon"] });
scenario("03g-maj-arreter", { etat: directe, avancements: maj, pause: copie(maj) }, { gestes: async (clic, p) => { await clic("Fermer"); await p.getByRole("dialog").getByRole("button", { name: "Arrêter", exact: true }).click(); }, texte: "Installation", appels: ["annuler"] });
scenario("03h-maj-arreter-question", { etat: directe, avancements: maj, pause: copie(maj) }, { gestes: (clic) => clic("Fermer"), texte: "Tout sera remis comme avant." });
// Même version : la même demande répare (« Installer le panneau »), et le dit.
const reparation = lire("etat-reparation"), repare = lire("reparation");
scenario("03i-reparation-directe", { etat: reparation, avancements: repare, pause: copie(repare) }, { texte: "Réparation" });
scenario("03j-reparation-finie", { etat: reparation, avancements: repare }, { texte: "C'est réparé" });
scenario("04-maintenance", { etat: maintenance }, { texte: "Réparer" });
scenario("04b-maintenance-maj", { etat: lire("etat-mise-a-jour") }, { texte: "Mettre à jour" });
scenario("04c-maintenance-fermer", { etat: maintenance }, { gestes: (clic) => clic("Fermer"), texte: "Réparer", appels: ["fenetre fermer"] });
const desinstallation = lire("desinstallation");
scenario("05-desinstaller", { etat: maintenance, medias: lire("medias") }, { gestes: (clic) => clic("Désinstaller"), texte: "Effacer aussi tes fichiers (2 fichiers" });
scenario("05b-desinstalle", { etat: maintenance, medias: lire("medias"), avancements: desinstallation }, { gestes: async (clic) => { await clic("Désinstaller"); await clic("Désinstaller"); }, texte: "C'est désinstallé", appels: ["desinstaller true true"] });
scenario("05c-tout-effacer", { etat: maintenance, medias: lire("medias"), avancements: desinstallation }, { gestes: async (clic, p) => { await clic("Désinstaller"); await p.getByRole("switch").first().click(); await p.getByRole("switch").last().click(); await clic("Désinstaller"); }, texte: "C'est désinstallé", appels: ["desinstaller false false"] });

let k = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (k < essais.length) await jouer(...essais[k++]); }));

await navigateur.close();
serveur.close();
console.log(`${faits} écrans, ${problemes.length} problème(s).`);
process.exit(problemes.length ? 1 : 0);
