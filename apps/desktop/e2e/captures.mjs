// Captures de l'interface avec la maquette. Usage : npm run build && node e2e/captures.mjs [dossier] [filtre]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ici, ouvrirBanc } from "./banc.mjs";

const sortie = process.argv[2] || join(ici, "captures"), filtre = process.argv[3] ? new RegExp(process.argv[3]) : null;
mkdirSync(sortie, { recursive: true });
const HIVER = "2026-12-23T18:00:00+01:00", ETE = "2027-06-10T18:00:00+02:00";
const onglet = (nom) => async (p) => { await p.locator(".onglet", { hasText: nom }).click(); };
const clic = (sel) => async (p) => { await p.locator(sel).first().click(); };
const suite = (...f) => async (p) => { for (const g of f) { await g(p); await p.clock.runFor(250); } };

const choisir = (nom) => async (p) => { await p.getByRole("menuitem", { name: nom }).click(); };
const DISQUES = suite(async (p) => { await p.getByRole("button", { name: "Ajouter" }).first().click(); }, async (p) => { await p.getByRole("menuitem", { name: /Chercher sur mes disques/ }).click(); });

/** Petite fenêtre de mise à jour, dans l'état donné. */
const PETITE = (etat, date = HIVER, plus = {}) => ({ date, chemin: "/maj.html", largeur: 360, hauteur: 440, faire: async (p) => { await p.evaluate((e) => window.__maquette.maj({ version: "3.1.0", ...e }), etat); await p.clock.runFor(700); }, ...plus });

const PLANS = {
  "maj-recherche": PETITE({ phase: "recherche" }),
  "maj-telechargement": PETITE({ phase: "telechargement", fait: 12_600_000, total: 41_200_000 }),
  "maj-telechargement-ete": PETITE({ phase: "telechargement", fait: 30_600_000, total: 41_200_000 }, ETE),
  "maj-installation": PETITE({ phase: "installation" }, ETE),
  "maj-erreur": PETITE({ phase: "erreur", message: "Le site ne répond pas. Vérifie ta connexion." }, ETE),
  "maj-150": PETITE({ phase: "telechargement", fait: 12_600_000, total: 41_200_000 }, ETE, { echelle: 1.5 }),
  "accueil-noel": { date: HIVER },
  "accueil-nuit": { date: ETE },
  "accueil-jour": { date: ETE, theme: "jour" },
  "accueil-vide": { date: HIVER, s: { vide: true } },
  "accueil-petit": { date: HIVER, largeur: 860, hauteur: 600 },
  "accueil-125": { date: HIVER, echelle: 1.25 },
  "accueil-lien": { date: HIVER, s: { maj: "disponible" }, faire: async (p) => { await p.locator(".saisie input").fill("https://www.youtube.com/watch?v=essai"); } },
  "accueil-cours": {
    date: HIVER, s: { nom: "Élodie" }, faire: async (p) => {
      await p.locator(".saisie input").fill("https://www.youtube.com/watch?v=maree");
      await p.keyboard.press("Enter");
      await p.clock.runFor(400);
      await p.evaluate(() => window.__maquette.avancer({ etat: "telechargement", titre: "Marée basse au cap Fréhel", duree: 193, recus: 18_400_000, total: 52_100_000, vitesse: 3_240_000, progression: 0.353 }));
    },
  },
  "accueil-prepa": { date: HIVER, s: { moteur: "absent", vide: true }, faire: async (p) => { await p.evaluate(() => window.__maquette.moteur({ etat: "installation", etape: "telechargement", fait: 9_000_000, total: 18_000_000 })); } },
  "medias": { date: ETE, faire: onglet("Médias") },
  "medias-choix": { date: HIVER, faire: suite(onglet("Médias"), async (p) => { await p.locator(".carte").nth(1).click(); await p.keyboard.down("Control"); await p.locator(".carte").nth(2).click(); await p.keyboard.up("Control"); }) },
  "medias-apercu": { date: ETE, faire: suite(onglet("Médias"), async (p) => { await p.locator(".carte").nth(3).dblclick(); }) },
  "applis-jour": { date: ETE, theme: "jour", faire: onglet("Applis") },
  "medias-jour": { date: HIVER, theme: "jour", faire: onglet("Médias") },
  "applis": { date: HIVER, s: { smartcut: "absent" }, faire: onglet("Applis") },
  "applis-maj": { date: ETE, s: { smartcut: "maj", introuvable: true }, faire: onglet("Applis") },
  "reglages": { date: HIVER, faire: onglet("Réglages") },
  "reglages-avance": { date: ETE, hauteur: 1240, faire: suite(onglet("Réglages"), clic(".reglages-plus")) },
  "dossier": { date: HIVER, s: { dossierBloque: "videos" }, faire: clic(".reglettes-dossier") },
  "profil": { date: HIVER, s: { nom: "Élodie" }, faire: suite(clic(".barre-portrait"), clic(".profil-boutons .btn:nth-child(2)"), clic(".portraits button:nth-child(2)")) },
  "accueil-150": { date: HIVER, echelle: 1.5 },
  "accueil-grand": { date: ETE, largeur: 1920, hauteur: 1040 },
  "accueil-liens": { date: ETE, faire: async (p) => { await p.locator(".saisie input").fill("https://vimeo.com/11 https://vimeo.com/22 https://vimeo.com/33"); } },
  "accueil-pas-un-lien": { date: ETE, faire: async (p) => { await p.locator(".saisie input").fill("bonjour la chouette"); await p.keyboard.press("Enter"); } },
  "accueil-dossier-refuse": { date: ETE, s: { vide: true }, largeur: 860, hauteur: 600, faire: async (p) => { await p.locator(".saisie input").fill("https://vimeo.com/11"); await p.keyboard.press("Enter"); await p.locator(".rang").waitFor(); await p.evaluate(() => window.__maquette.avancer({ etat: "erreur", code: "dossier", titre: "Marée basse", erreur: "Windows bloque l'écriture dans « C:\\Users\\Élodie\\Videos\\AETHRYON ». Choisis un autre dossier." })); await p.locator('.rang[data-etat="erreur"]').waitFor(); } },
  "accueil-maj-conversion": { date: HIVER, s: { vide: true, maj: "disponible" }, faire: async (p) => { await p.locator(".saisie input").fill("https://vimeo.com/11"); await p.keyboard.press("Enter"); await p.locator(".rang").waitFor(); await p.locator(".maj").click(); await p.getByRole("dialog").waitFor(); } },
  "accueil-maj": { date: HIVER, s: { maj: "disponible" }, faire: async (p) => { await p.evaluate(() => window.__maquette.maj({ phase: "telechargement", fait: 12_600_000, total: 30_000_000 })); } },
  "accueil-moteur": { date: ETE, s: { moteur: "erreur" } },
  "accueil-plus": { date: ETE, faire: clic(".conversions .entete .btn") },
  "accueil-effacer": { date: ETE, faire: suite(clic(".conversions .entete .btn"), choisir("Effacer l'historique")) },
  "medias-vide": { date: ETE, s: { vide: true }, faire: onglet("Médias") },
  "medias-petit": { date: ETE, largeur: 860, hauteur: 600, faire: onglet("Médias") },
  "medias-disques": { date: ETE, faire: suite(onglet("Médias"), DISQUES) },
  "medias-disques-cours": { date: ETE, s: { scanLent: 60000 }, faire: suite(onglet("Médias"), DISQUES, clic(".dossiers .dossier"), async (p) => { await p.locator(".dialogue .btn--or").click(); }) },
  "medias-son": { date: ETE, faire: suite(onglet("Médias"), async (p) => { await p.locator(".carte", { hasText: "MP3" }).first().dblclick(); }) },
  "applis-cours": { date: HIVER, s: { smartcut: "absent" }, faire: suite(onglet("Applis"), clic("[data-appli=smartcut] .btn--or"), async (p) => { await p.evaluate(() => window.__maquette.smartcut.avancer({ etape: "telechargement", fait: 61_000_000, total: 184_000_000 })); }) },
  "applis-petit": { date: ETE, largeur: 860, hauteur: 600, s: { smartcut: "maj" }, faire: onglet("Applis") },
  "applis-panneau": { date: ETE, faire: suite(onglet("Applis"), clic("[data-appli=premiere] .btn:last-child"), choisir("Réinstaller le panneau")) },
  "licences": { date: ETE, faire: suite(onglet("Réglages"), clic(".reglages-plus"), async (p) => { await p.getByRole("button", { name: "Lire" }).click(); }) },
  "profil-compte": { date: ETE, faire: suite(clic(".barre-portrait"), clic(".compte .btn")) },
  "profil-relie": { date: ETE, s: { compte: "utilisateur", nom: "Élodie" }, faire: clic(".barre-portrait") },
  "profil-photo": { date: ETE, faire: suite(clic(".barre-portrait"), async (p) => { await p.locator(".dialogue input[type=file]").setInputFiles(join(ici, "fixtures/coucher-4s-1280.jpg")); await p.waitForSelector(".cadrage"); }) },
  "depot": { date: HIVER, faire: async (p) => { await p.evaluate(() => window.__maquette.flux.entrer(["E:\\Tournage\\Clip nuit.mov", "E:\\Tournage\\Plage.mp4"], 500, 400)); } },
  "depot-refus": { date: ETE, faire: async (p) => { await p.evaluate(() => window.__maquette.flux.entrer(["E:\\Tournage\\notes.txt"], 500, 400)); await p.clock.runFor(200); await p.evaluate(() => window.__maquette.flux.survoler(501, 400)); } },
  "depot-dossier": { date: ETE, faire: async (p) => { await p.evaluate(() => { const c = ["E:\\Tournage\\Jour 2"]; window.__maquette.flux.entrer(c, 500, 400); }); await p.clock.runFor(200); await p.evaluate(() => window.__maquette.flux.deposer(["E:\\Tournage\\Jour 2"], 500, 400)); } },
  "depot-copie": { date: ETE, s: { importLent: true }, attendre: 700, faire: async (p) => { await p.evaluate(() => { const c = ["E:\\Tournage\\Clip nuit.mov", "E:\\Tournage\\Plage.mp4", "E:\\Tournage\\Port.mp4"]; window.__maquette.flux.entrer(c, 500, 400); }); await p.clock.runFor(200); await p.evaluate(() => window.__maquette.flux.deposer(["E:\\Tournage\\Clip nuit.mov", "E:\\Tournage\\Plage.mp4", "E:\\Tournage\\Port.mp4"], 500, 400)); } },
  "quai": { date: ETE, faire: suite(onglet("Médias"), async (p) => {
    const b = await p.locator(".carte").nth(1).boundingBox();
    await p.mouse.move(b.x + 40, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 80, b.y + 80, { steps: 4 });
    await p.evaluate(() => { const m = window.__maquette, g = m.flux.glisser(); const x = m.etat.index.medias.find((y) => g && g.ids.includes(y.id)); m.flux.entrer([x.chemin], 560, 700); });
  }) },
  "zone-menu": { date: HIVER, chemin: "/zone-menu.html", largeur: 300, hauteur: 150, faire: async (p) => { await p.evaluate(() => window.__maquette.emettre("zone-menu-ouvrir", { cote: "bas", verre: false, animations: "systeme" })); await p.clock.runFor(300); await p.locator("#zm-dossier").hover(); } },
  "menu": { date: ETE, faire: clic(".rang[data-etat=pret] .rang-actions .btn:last-child") },
};

const banc = await ouvrirBanc();
const file = Object.entries(PLANS).filter(([nom]) => !filtre || filtre.test(nom));
let souci = 0;
async function ouvrier() {
  for (let x = file.shift(); x; x = file.shift()) {
    const [nom, o] = x;
    const { p, ctx, erreurs } = await banc.page(o.s, o);
    await p.clock.runFor(900);
    if (o.faire) await o.faire(p).catch((e) => erreurs.push(String(e).split("\n").slice(0, 3).join(" ")));
    await p.clock.runFor(o.attendre ?? 1200);
    if (!/^(quai|zone)/.test(nom)) await p.mouse.move(2, 400);
    await p.waitForTimeout(120);
    await p.screenshot({ path: join(sortie, `${nom}.png`) });
    if (erreurs.length) { souci++; console.log(nom, erreurs.slice(0, 4)); } else console.log(nom, "ok");
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: 6 }, ouvrier));
await banc.fermer();
process.exit(souci ? 1 : 0);
