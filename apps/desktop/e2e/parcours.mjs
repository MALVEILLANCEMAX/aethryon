// Les gestes de l'utilisateur, rejoués dans l'interface construite (dist/) avec la maquette du cœur. Chaque essai a sa page ;
// une erreur de console le fait échouer. Usage : npx vite build && node e2e/parcours.mjs [filtre]
// Rien n'est « réel » ici : ce qui dépend de Windows, du réseau ou de Premiere Pro n'est pas démontré par cet essai.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ici, ouvrirBanc } from "./banc.mjs";

const filtre = process.argv[2] ? new RegExp(process.argv[2]) : null;
const AXE = process.env.AXE || require.resolve("axe-core/axe.min.js");
const HIVER = "2026-12-23T18:00:00+01:00", ETE = "2027-06-10T18:00:00+02:00";
const banc = await ouvrirBanc();
const essais = [];
const essai = (nom, options, f) => { if (!filtre || filtre.test(nom)) essais.push([nom, options, f]); };
const verifier = (vrai, quoi) => { if (!vrai) throw new Error(quoi); };
const egal = (a, b, quoi) => verifier(JSON.stringify(a) === JSON.stringify(b), `${quoi} : ${JSON.stringify(a)} au lieu de ${JSON.stringify(b)}`);

/** Appels reçus par le cœur simulé, avec leurs arguments. */
const appels = (p, cmd) => p.evaluate((c) => (window.__maquette.journal ?? []).filter((x) => x.cmd === c).map((x) => x.args), cmd);
const jusqua = async (p, f, quoi, ms = 3500) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((r) => setTimeout(r, 30))) { if (await f()) return; }
  throw new Error(`jamais arrivé : ${quoi}`);
};
const onglet = (p, nom) => p.locator(".onglet", { hasText: nom }).click();
const avis = (p, texte) => p.locator(".avis-carte", { hasText: texte });
const champ = (p) => p.locator(".saisie input");
const ext = (c) => `C:\\Users\\Élodie\\${c}`;

// ---- Convertir ----------------------------------------------------------------------------------------------------
essai("coller, convertir, ouvrir", { s: { vide: true, pressePapiers: "  https://www.youtube.com/watch?v=abc12345678  " } }, async (p) => {
  await p.getByRole("button", { name: "Coller" }).click();
  await jusqua(p, async () => (await champ(p).inputValue()) === "https://www.youtube.com/watch?v=abc12345678", "le lien dans le champ");
  egal(await p.locator(".saisie-site").textContent(), "YouTube", "site reconnu");
  await p.getByRole("button", { name: "Convertir", exact: true }).click();
  await p.locator('.rang[data-etat="cours"]').waitFor();
  egal(await champ(p).inputValue(), "", "champ vidé");
  egal(await appels(p, "convertir_lien"), [{ url: "https://www.youtube.com/watch?v=abc12345678", format: "mp4", par: "auto" }], "demande");
  await p.evaluate(() => window.__maquette.avancer({ etat: "telechargement", titre: "Marée basse", duree: 193, recus: 18_400_000, total: 52_100_000, vitesse: 3_240_000, progression: 0.353 }));
  await p.locator(".rang", { hasText: "Marée basse" }).waitFor();
  verifier(/17,5\s?Mo sur 49,7\s?Mo/.test(await p.locator(".rang-mesure").textContent()), `mesure : ${await p.locator(".rang-mesure").textContent()}`);
  egal(await p.locator('[role="progressbar"]').first().getAttribute("aria-valuenow"), "35", "jauge");
  await p.evaluate((c) => window.__maquette.avancer({ etat: "pret", progression: 1, chemin: c, taille: 52_100_000 }), ext("Downloads\\AETHRYON\\Marée basse.mp4"));
  const r = p.locator('.rang[data-etat="pret"]');
  await r.waitFor();
  await r.getByRole("button", { name: "Ouvrir", exact: true }).click();
  await r.getByRole("button", { name: "Voir dans le dossier" }).click();
  egal((await appels(p, "transfert_ouvrir")).map((a) => a.action), ["ouvrir", "explorateur"], "ouverture");
});
essai("presse-papiers sans lien", { s: { pressePapiers: "bonjour" } }, async (p) => {
  await p.getByRole("button", { name: "Coller" }).click();
  await avis(p, "Aucun lien copié").waitFor();
  egal(await appels(p, "convertir_lien"), [], "rien demandé");
});
essai("ce n'est pas un lien", {}, async (p) => {
  await champ(p).fill("javascript:alert(1)");
  await p.keyboard.press("Enter");
  await avis(p, "Ce n'est pas un lien").waitFor();
  egal(await appels(p, "convertir_lien"), [], "rien demandé");
  await champ(p).press("Escape");
  egal(await champ(p).inputValue(), "", "Échap vide le champ");
});
essai("plusieurs liens en son", { s: { vide: true } }, async (p) => {
  await p.getByRole("radio", { name: "Son" }).click();
  await p.evaluate(() => {
    const d = new DataTransfer();
    d.setData("text/plain", "https://vimeo.com/11\nhttps://vimeo.com/22  https://vimeo.com/11 et puis https://www.tiktok.com/@a/video/33");
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await p.getByRole("button", { name: "Convertir 3 liens" }).click();
  await jusqua(p, async () => (await p.locator('.rang[data-etat="cours"]').count()) === 3, "trois lignes");
  egal((await appels(p, "convertir_lien")).map((a) => `${a.format} ${a.url}`), ["mp3 https://vimeo.com/11", "mp3 https://vimeo.com/22", "mp3 https://www.tiktok.com/@a/video/33"], "demandes");
  egal(await p.evaluate(() => localStorage.getItem("aethryon:format")), "mp3", "format retenu");
});
essai("site refusé : dit clairement, lien gardé", { s: { conversionRefusee: "Spotify ne permet pas la conversion." } }, async (p) => {
  await champ(p).fill("https://open.spotify.com/track/abc");
  await p.keyboard.press("Enter");
  await avis(p, "Spotify ne permet pas la conversion.").waitFor();
  egal(await champ(p).inputValue(), "https://open.spotify.com/track/abc", "lien gardé");
});
essai("conversion ratée : réessayer remplace la ligne", {}, async (p) => {
  const l = p.locator('.rang[data-etat="erreur"]').first(), id = await l.getAttribute("data-transfert");
  await l.getByRole("button", { name: "Réessayer" }).click();
  await p.locator('.rang[data-etat="cours"]').waitFor();
  await jusqua(p, async () => (await p.locator(`[data-transfert="${id}"]`).count()) === 0, "ancienne ligne retirée");
  egal((await appels(p, "convertir_lien")).map((a) => a.par), ["auto"], "jamais le serveur tout seul");
});
essai("passer par le serveur demande un compte", { s: { vide: true } }, async (p) => {
  await champ(p).fill("https://www.youtube.com/watch?v=robot");
  await p.keyboard.press("Enter");
  await p.locator('.rang[data-etat="cours"]').waitFor();
  await p.evaluate(() => window.__maquette.avancer({ etat: "erreur", code: "robot", erreur: "Le site demande de prouver que tu n'es pas un robot." }));
  await p.getByRole("button", { name: "Passer par le serveur" }).click();
  await avis(p, "Il faut un compte").getByRole("button", { name: "Relier mon compte" }).click();
  await p.getByRole("dialog", { name: "Ton profil" }).waitFor();
  egal((await appels(p, "convertir_lien")).length, 1, "aucune demande au serveur");
});
essai("annuler une conversion", { s: { vide: true } }, async (p) => {
  await champ(p).fill("https://vimeo.com/11");
  await p.keyboard.press("Enter");
  await p.locator(".rang").getByRole("button", { name: "Annuler" }).click();
  await jusqua(p, async () => (await p.locator(".rang").count()) === 0, "la ligne s'en va");
  egal((await appels(p, "transfert_piloter")).map((a) => a.action), ["annuler"], "annulation");
});
essai("historique : retirer, puis tout effacer", {}, async (p) => {
  const n = await p.locator(".rang").count();
  await p.locator('.rang[data-etat="pret"]').first().getByRole("button", { name: "Plus" }).click();
  await p.getByRole("menuitem", { name: "Retirer de la liste" }).click();
  await jusqua(p, async () => (await p.locator(".rang").count()) === n - 1, "une ligne de moins");
  await p.locator(".conversions .entete .btn").click();
  await p.getByRole("menuitem", { name: "Effacer l'historique" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Effacer" }).click();
  await p.getByText("Rien encore.").waitFor();
});
essai("fichier déplacé : dit", { s: { fichierDeplace: true } }, async (p) => {
  await p.evaluate(() => { window.__SCENARIO__.fichierDeplace = document.querySelector('.rang[data-etat="pret"]').dataset.transfert; });
  await p.locator('.rang[data-etat="pret"]').first().getByRole("button", { name: "Ouvrir", exact: true }).click();
  await jusqua(p, async () => (await appels(p, "transfert_ouvrir")).length === 1, "demande d'ouverture");
});
essai("première fois : le PC se prépare tout seul", { s: { vide: true, moteur: "absent" } }, async (p) => {
  await jusqua(p, async () => (await appels(p, "moteur_installer")).length === 1, "installation du moteur lancée une seule fois");
  await p.getByText("Ton PC se prépare, une seule fois.").waitFor();
  await p.evaluate(() => window.__maquette.moteur({ etat: "erreur", message: "Pas de connexion à Internet." }));
  await p.locator(".prepa").getByRole("button", { name: "Réessayer" }).click();
  egal((await appels(p, "moteur_installer")).length, 2, "nouvel essai au clic");
  await p.evaluate(() => window.__maquette.moteur({ etat: "pret", versions: { ytdlp: "2026.12.12", ffmpeg: "8.1.4", quickjs: "0.11" } }));
  await jusqua(p, async () => (await p.locator(".prepa").count()) === 0, "le bandeau s'en va");
});

// ---- Dossier, mise à jour, profil -----------------------------------------------------------------------------------
essai("changer de dossier, dossier bloqué par Windows", { s: { dossierBloque: "videos" } }, async (p) => {
  await p.locator(".reglettes-dossier").click();
  const d = p.getByRole("dialog");
  await d.getByText("Windows bloque l'écriture ici").waitFor();
  verifier(await d.getByRole("radio", { name: /Vidéos/ }).isDisabled(), "le dossier bloqué ne se choisit pas");
  verifier(await d.getByRole("radio", { name: /Téléchargements/ }).isChecked(), "le dossier actuel est coché");
  await d.getByRole("radio", { name: /Bureau/ }).click();
  await avis(p, "Dossier changé").waitFor();
  egal(await appels(p, "config_modifier"), [{ modif: { dossierMedias: ext("Desktop\\AETHRYON") } }], "réglage");
  egal((await p.locator(".reglettes-dossier .coupe").textContent()).trim(), "Bureau", "affiché sur l'accueil");
});
essai("aucun dossier n'accepte le fichier : en choisir un relance la conversion", { s: { vide: true } }, async (p) => {
  await champ(p).fill("https://vimeo.com/11");
  await p.keyboard.press("Enter");
  await p.locator(".rang").waitFor();
  await p.evaluate(() => window.__maquette.avancer({ etat: "erreur", code: "dossier", erreur: "Windows bloque l'écriture dans « Vidéos ». Choisis un autre dossier." }));
  await p.locator(".rang").getByRole("button", { name: "Changer de dossier" }).click();
  await p.getByRole("dialog").getByRole("radio", { name: /Bureau/ }).click();
  await jusqua(p, async () => (await appels(p, "convertir_lien")).length === 2, "conversion relancée");
  egal((await appels(p, "config_modifier")).map((a) => a.modif), [{ dossierMedias: ext("Desktop\\AETHRYON") }], "réglage");
  await jusqua(p, async () => (await p.locator('.rang[data-etat="erreur"]').count()) === 0 && (await p.locator(".rang").count()) === 1, "la ligne en erreur est remplacée");
});
essai("le dossier par défaut se lit en entier", { largeur: 860, hauteur: 600 }, async (p) => {
  const [texte, coupe] = await p.locator(".reglettes-dossier .coupe").evaluate((e) => [e.textContent.trim(), e.scrollWidth > e.clientWidth]);
  egal([texte, coupe], ["Téléchargements", false], "nom du dossier");
});
essai("mise à jour : bouton, avis, un clic", { s: { maj: "disponible" } }, async (p) => {
  const b = p.locator(".maj");
  await b.waitFor();
  await avis(p, "Nouvelle mise à jour").waitFor();
  await b.click();
  await jusqua(p, async () => (await appels(p, "maj_installer")).length === 1, "installation demandée");
  await jusqua(p, async () => (await avis(p, "Nouvelle mise à jour").count()) === 0, "l'avis s'en va");
  await p.evaluate(() => window.__maquette.maj({ phase: "telechargement", fait: 12_800_000, total: 32_000_000 }));
  await p.locator(".maj", { hasText: "40 %" }).waitFor();
  verifier(await b.isDisabled(), "un seul clic suffit");
  await p.evaluate(() => window.__maquette.maj({ phase: "erreur", message: "Téléchargement interrompu." }));
  await jusqua(p, async () => !(await b.isDisabled()), "on peut réessayer");
});
essai("mise à jour pendant une conversion : attend la fin, puis part seule", { s: { vide: true, maj: "disponible" } }, async (p) => {
  await champ(p).fill("https://vimeo.com/11");
  await p.keyboard.press("Enter");
  await p.locator(".rang").waitFor();
  await p.locator(".maj").click();
  const d = p.getByRole("dialog", { name: "Une conversion est en cours" });
  await d.waitFor();
  await p.keyboard.press("Escape");
  await d.waitFor({ state: "detached" });
  await p.locator(".maj").click();
  await d.getByRole("button", { name: "Quand c'est fini" }).click();
  await p.locator('.maj[aria-label="Mise à jour dès la fin de tes conversions"]').waitFor();
  egal((await appels(p, "maj_installer")).length, 0, "rien ne part avant la fin");
  await p.evaluate(() => window.__maquette.avancer({ etat: "pret", progression: 1 }));
  await jusqua(p, async () => (await appels(p, "maj_installer")).length === 1, "mise à jour lancée à la fin");
});
essai("réparer pendant une conversion : tout de suite si on le veut", { s: { vide: true } }, async (p) => {
  await champ(p).fill("https://vimeo.com/12");
  await p.keyboard.press("Enter");
  await p.locator(".rang").waitFor();
  await onglet(p, "Réglages");
  await p.getByText("Avancé", { exact: true }).click();
  await p.getByRole("button", { name: "Réparer" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Maintenant" }).click();
  await jusqua(p, async () => (await appels(p, "reparer_avec_setup")).length === 1, "réparation demandée");
});
essai("petite fenêtre : cherche, télécharge, plus tard", { chemin: "/maj.html", largeur: 360, hauteur: 440, s: { maj: "recherche" } }, async (p) => {
  await p.getByText("Recherche de mises à jour").waitFor();
  egal(await p.getByRole("button").count(), 0, "aucun bouton pendant la recherche");
  await p.evaluate(() => window.__maquette.maj({ phase: "telechargement", version: "3.1.0", fait: 10_485_760, total: 41_943_040 }));
  await p.getByText(/10,0\sMo sur 40,0\sMo/).waitFor();
  egal(await p.locator('[role="progressbar"]').getAttribute("aria-valuenow"), "25", "jauge");
  await p.getByRole("button", { name: "Plus tard" }).click();
  egal((await appels(p, "maj_fermer")).length, 1, "remise à plus tard");
  await p.evaluate(() => window.__maquette.maj({ phase: "installation" }));
  await p.getByText("AETHRYON se rouvre tout seul").waitFor();
  egal(await p.getByRole("button").count(), 0, "plus de bouton une fois le setup lancé");
});
essai("petite fenêtre : échec, réessayer ou ouvrir", { chemin: "/maj.html", largeur: 360, hauteur: 440, s: { maj: "erreur" } }, async (p) => {
  await p.evaluate(() => window.__maquette.maj({ phase: "erreur", version: "3.1.0", message: "Le site ne répond pas." }));
  await p.getByRole("alert").getByText("Le site ne répond pas.").waitFor();
  await p.getByRole("button", { name: "Ouvrir AETHRYON" }).click();
  await p.getByRole("button", { name: "Réessayer" }).click();
  await p.getByText("Téléchargement").waitFor();
  egal([(await appels(p, "maj_fermer")).length, (await appels(p, "maj_installer")).length], [1, 1], "commandes");
});
essai("petite fenêtre : toujours de nuit", { chemin: "/maj.html", largeur: 360, hauteur: 440, date: ETE, theme: "jour" }, async (p) => {
  egal(await p.evaluate(() => document.documentElement.dataset.theme ?? null), null, "thème");
});
essai("à jour : aucun bouton", { s: { maj: "a-jour" } }, async (p) => { egal(await p.locator(".maj").count(), 0, "bouton"); });
essai("profil : nom, portrait, photo cadrée, retrait", { s: {} }, async (p) => {
  await p.locator(".barre-portrait").click();
  const d = p.getByRole("dialog");
  await d.getByLabel("Ton nom").fill("  Élodie ");
  await d.getByLabel("Ton nom").press("Enter");
  await jusqua(p, async () => (await appels(p, "profil_enregistrer")).length === 1, "nom enregistré");
  egal((await appels(p, "profil_enregistrer"))[0], { nom: "Élodie", image: null }, "nom seul");
  await d.getByRole("button", { name: "Chouette" }).click();
  egal(await d.locator(".portraits button").count(), 8, "huit portraits");
  await d.locator(".portraits button").nth(2).click();
  await p.locator('input[type="file"]').setInputFiles(join(ici, "fixtures/coucher-4s-1280.jpg"));
  await p.getByRole("dialog", { name: "Cadrer la photo" }).getByRole("button", { name: "Garder" }).click();
  await jusqua(p, async () => (await appels(p, "profil_enregistrer")).length === 3, "photo enregistrée");
  const tailles = await p.evaluate(async () => {
    const l = window.__maquette.journal.filter((x) => x.cmd === "profil_enregistrer" && x.args.image).map((x) => x.args.image);
    return Promise.all(l.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(`${u.slice(0, 22)} ${i.naturalWidth}x${i.naturalHeight}`); i.onerror = () => ok("illisible"); i.src = u; })));
  });
  egal(tailles, ["data:image/png;base64, 256x256", "data:image/png;base64, 256x256"], "PNG de 256 × 256");
  await d.getByRole("button", { name: "Retirer la photo" }).click();
  egal((await appels(p, "profil_image_retirer")).length, 1, "retrait");
  await d.getByRole("button", { name: "Terminé" }).click();
  egal(await d.count(), 0, "fenêtre fermée");
});
essai("compte : code, puis relié", { s: {} }, async (p) => {
  await p.locator(".barre-portrait").click();
  await p.getByRole("dialog").getByRole("button", { name: /Relier/ }).click();
  await p.getByText("BCDF-GHJK").waitFor();
  await p.evaluate(() => window.__maquette.compte.autoriser());
  await p.getByRole("dialog").getByRole("button", { name: "Se déconnecter" }).waitFor();
});

// ---- Applis ----------------------------------------------------------------------------------------------------------
essai("SmartCut : installer puis désinstaller", { s: { smartcut: "absent" } }, async (p) => {
  await onglet(p, "Applis");
  const s = p.locator('[data-appli="smartcut"]');
  await s.getByRole("button", { name: "Installer" }).click();
  await p.evaluate(() => window.__maquette.smartcut.avancer({ etape: "telechargement", fait: 60_000_000, total: 120_000_000 }));
  await jusqua(p, async () => (await s.locator('[role="progressbar"]').getAttribute("aria-valuenow")) === "50", "avancement à 50 %");
  await p.evaluate(() => window.__maquette.smartcut.terminer());
  await s.getByText(/^Version/).waitFor();
  await s.getByRole("button", { name: "Plus" }).click();
  await p.getByRole("menuitem", { name: "Désinstaller" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Désinstaller" }).click();
  await s.getByText("Pas installé").waitFor();
  egal(await p.evaluate(() => window.__maquette.smartcut.appels), ["installer:installer", "desinstaller:false"], "opérations");
});
essai("SmartCut : Premiere ouvert, dit et rien de cassé", { s: { smartcut: "absent", smartcutEchec: "premiere-ouvert" } }, async (p) => {
  await onglet(p, "Applis");
  await p.locator('[data-appli="smartcut"]').getByRole("button", { name: "Installer" }).click();
  await p.locator(".avis-carte", { hasText: /ferme-le/ }).waitFor();
});
essai("extension et panneau", { s: { panneauAbsent: true } }, async (p) => {
  await onglet(p, "Applis");
  await p.locator('[data-appli="extension"]').getByRole("button", { name: "Installer" }).click();
  egal(await appels(p, "ouvrir_site"), [{ page: "extension" }], "page du site");
});

// ---- Médias, glisser-déposer --------------------------------------------------------------------------------------
essai("médias : filtre, recherche, aperçu, Échap", {}, async (p) => {
  await onglet(p, "Médias");
  await p.locator(".carte").first().waitFor();
  await p.getByRole("radio", { name: "Sons" }).click();
  await jusqua(p, async () => (await p.locator(".carte").count()) === 2, "deux sons");
  await p.getByRole("radio", { name: "Tout" }).click();
  await p.locator(".medias-recherche input").fill("vertical");
  await jusqua(p, async () => (await p.locator(".carte").count()) === 1, "un résultat");
  await p.locator(".carte").dblclick();
  await p.locator('.page[data-page="apercu"]').waitFor();
  await p.keyboard.press("Escape");
  await p.locator('.page[data-page="medias"]').waitFor();
});
essai("déposer des fichiers", { s: { importLent: true } }, async (p) => {
  const c = ["E:\\Tournage\\Clip nuit.mov", "E:\\Tournage\\Plage.mp4"];
  await p.evaluate((c) => window.__maquette.flux.entrer(c, 500, 400), c);
  await p.getByText("Lâche ces 2 fichiers ici").waitFor();
  await p.evaluate((c) => window.__maquette.flux.deposer(c, 500, 400), c);
  await p.locator(".op", { hasText: "Copie de 2 fichiers" }).waitFor();
  await jusqua(p, async () => (await p.locator(".calque").count()) === 0, "le voile s'en va");
  await avis(p, "2 fichiers ajoutés").waitFor({ timeout: 9000 });
});
essai("déposer un fichier refusé", {}, async (p) => {
  const c = ["E:\\Tournage\\notes.txt"];
  await p.evaluate((c) => window.__maquette.flux.entrer(c, 500, 400), c);
  await p.evaluate(() => window.__maquette.flux.survoler(501, 400));
  await p.getByText("Pas ce fichier-là").waitFor();
  await p.evaluate((c) => window.__maquette.flux.deposer(c, 500, 400), c);
  await avis(p, "Pas ce fichier-là").waitFor();
  egal(await appels(p, "importer_fichiers"), [], "rien copié");
});
essai("glisser un média : quai vers Premiere", {}, async (p) => {
  await onglet(p, "Médias");
  const b = await p.locator(".carte").nth(1).boundingBox();
  await p.mouse.move(b.x + 60, b.y + 60);
  await p.mouse.down();
  await p.mouse.move(b.x + 90, b.y + 80, { steps: 4 });
  await jusqua(p, async () => (await appels(p, "glisser_medias")).length === 1, "glisser natif demandé");
  await p.locator(".quai").waitFor();
  await p.evaluate(() => window.__maquette.flux.relacher());
  await p.mouse.up();
  await jusqua(p, async () => (await p.locator(".quai").count()) === 0, "le quai se ferme");
});

// ---- Clavier, démarrage, décor ------------------------------------------------------------------------------------
essai("clavier : pages, fenêtre, retour du focus", {}, async (p) => {
  for (const [t, page] of [["2", "medias"], ["3", "applis"], ["4", "reglages"], ["1", "accueil"]]) { await p.keyboard.press(`Control+${t}`); await p.locator(`.page[data-page="${page}"]`).waitFor(); }
  const b = p.locator(".reglettes-dossier");
  await b.focus();
  await p.keyboard.press("Enter");
  await p.getByRole("dialog").waitFor();
  for (let i = 0; i < 8; i++) { await p.keyboard.press("Tab"); verifier(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), "le focus sort de la fenêtre"); }
  await p.keyboard.press("Escape");
  await jusqua(p, async () => (await p.getByRole("dialog").count()) === 0, "Échap ferme");
  verifier(await b.evaluate((e) => e === document.activeElement), "le focus revient au bouton");
});
for (const [quoi, ouvrir] of [
  ["Licences", async (p) => { await onglet(p, "Réglages"); await p.locator(".reglages-plus").first().click(); await p.getByRole("button", { name: "Lire" }).click(); }],
  ["Disques", async (p) => { await onglet(p, "Médias"); await p.getByRole("button", { name: "Ajouter" }).first().click(); await p.getByRole("menuitem", { name: /Chercher sur mes disques/ }).click(); }],
  ["Dossier", async (p) => { await p.locator(".reglettes-dossier").click(); }],
]) {
  essai(`petite fenêtre, ${quoi} : boutons du bas toujours visibles`, { largeur: 860, hauteur: 600 }, async (p) => {
    await ouvrir(p);
    const d = p.locator(".dialogue");
    await d.waitFor();
    for (const haut of [0, 1e6]) {
      await d.evaluate((e, y) => { e.scrollTop = y; }, haut);
      const rates = await d.evaluate((e) => {
        const pied = e.querySelector(".dialogue-pied"), cadre = e.getBoundingClientRect(), l = [];
        for (const b of pied.querySelectorAll("button")) {
          const r = b.getBoundingClientRect(), vu = document.elementFromPoint(r.left + r.width / 2, r.bottom - 2);
          if (r.bottom > cadre.bottom - 8 || !(vu === b || b.contains(vu))) l.push(`${b.innerText} coupé (${Math.round(r.bottom)} / ${Math.round(cadre.bottom)})`);
        }
        // Tout en bas, le dernier contenu n'est pas caché derrière les boutons.
        if (e.scrollTop > 0 && pied.previousElementSibling.getBoundingClientRect().bottom > pied.getBoundingClientRect().top + 1) l.push("contenu sous les boutons");
        return l;
      });
      egal(rates, [], haut ? "en bas" : "en haut");
    }
  });
}
essai("démarrage lent : la chouette attend, puis l'accueil", { s: { etatLent: 1500 }, sansAttente: true }, async (p) => {
  await jusqua(p, async () => (await p.locator(".saisie").count()) === 1, "l'accueil", 5000);
  egal((await appels(p, "fenetre_prete")).length > 0, true, "fenêtre montrée");
});
essai("réglages : couleurs, animations, sons du démarrage", { date: HIVER }, async (p) => {
  await onglet(p, "Réglages");
  await p.getByRole("radio", { name: "Jour" }).click();
  egal(await p.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem("aethryon:theme")]), ["jour", "jour"], "Jour");
  await p.getByRole("switch", { name: "Décor de Noël" }).click();
  egal(await p.evaluate(() => [document.documentElement.dataset.saison ?? null, localStorage.getItem("aethryon:noel")]), [null, "non"], "décor coupé");
  await p.getByRole("switch", { name: "Ouvrir avec Windows" }).click();
  verifier((await appels(p, "config_modifier")).some((a) => "demarrageAuto" in a.modif), "démarrage avec Windows");
});
for (const [quand, attendu] of [["2026-11-30T23:58:00+01:00", false], ["2026-12-01T00:01:00+01:00", true], ["2027-01-06T23:58:00+01:00", true], ["2027-01-07T00:01:00+01:00", false]]) {
  essai(`décor de Noël le ${quand.slice(0, 16)} : ${attendu ? "oui" : "non"}`, { date: quand }, async (p) => {
    egal(await p.evaluate(() => [document.documentElement.dataset.saison === "noel", !!document.querySelector(".guirlande"), !!document.querySelector(".neige-toile")]), [attendu, attendu, attendu], "décor");
    if (attendu) { await onglet(p, "Réglages"); egal(await p.getByRole("switch", { name: "Décor de Noël" }).count(), 1, "réglage"); }
  });
}
essai("au repos, rien ne tourne", { date: null, calmeApres: true }, async (p) => {
  // Hors saison ou neige finie : ni image demandée, ni animation en cours, ni minuterie courte.
  await p.evaluate(() => { document.documentElement.removeAttribute("data-saison"); });
  await onglet(p, "Applis");
  await p.waitForTimeout(700);
  const n = await p.evaluate(() => new Promise((ok) => {
    let images = 0; const vrai = window.requestAnimationFrame;
    window.requestAnimationFrame = (f) => { images++; return vrai(f); };
    setTimeout(() => { window.requestAnimationFrame = vrai; ok({ images, animations: document.getAnimations().filter((a) => a.playState === "running").length }); }, 1200);
  }));
  egal(n, { images: 0, animations: 0 }, "au repos");
});
essai("menu de la zone de notification", { chemin: "/zone-menu.html" }, async (p) => {
  await jusqua(p, async () => !!(await p.evaluate(() => window.__maquette.zone)), "taille annoncée");
  const t = await p.evaluate(() => window.__maquette.zone);
  verifier(t.largeur >= 160 && t.largeur <= 480 && t.hauteur >= 60 && t.hauteur <= 480, `taille ${JSON.stringify(t)}`);
  await p.evaluate(() => window.__maquette.emettre("zone-menu-ouvrir", { cote: "bas", verre: false, animations: "systeme" }));
  await p.locator("#zm").press("End");
  await p.locator("#zm").press("Enter");
  await jusqua(p, async () => (await appels(p, "zone_menu_choisir")).length === 1, "action choisie");
  egal(await appels(p, "zone_menu_choisir"), [{ action: "quitter" }], "Quitter");
});

// ---- Accessibilité et tailles de fenêtre --------------------------------------------------------------------------
const PAGES = ["Accueil", "Médias", "Applis", "Réglages"];
const axe = readFileSync(AXE, "utf8");
for (const [nom, o] of [["Nuit", { date: ETE }], ["Jour", { date: ETE, theme: "jour" }], ["Noël", { date: HIVER }], ["Noël de jour", { date: HIVER, theme: "jour" }]]) {
  essai(`accessibilité : ${nom}`, { ...o, s: { maj: "disponible", nom: "Élodie", smartcut: "absent" }, calme: true, horloge: true }, async (p) => {
    await p.evaluate(axe);
    const soucis = [];
    const passer = async (ou) => {
      const r = await p.evaluate(() => window.axe.run(document, { resultTypes: ["violations"], runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }));
      for (const v of r.violations) soucis.push(`${ou} : ${v.id} (${v.nodes.length}) ${v.nodes[0].target} ${(v.nodes[0].any[0]?.message ?? "").slice(0, 120)}`);
    };
    for (const nomPage of PAGES) { await onglet(p, nomPage); await p.clock.runFor(400); if (nomPage === "Réglages") { await p.locator(".reglages-plus").click(); await p.clock.runFor(200); } await passer(nomPage); }
    await p.locator(".barre-portrait").click(); await p.clock.runFor(200); await passer("Profil");
    await p.keyboard.press("Escape"); await p.clock.runFor(200);
    await onglet(p, "Accueil"); await p.locator(".reglettes-dossier").click(); await p.clock.runFor(300); await passer("Dossier");
    verifier(soucis.length === 0, `\n    ${soucis.join("\n    ")}`);
  });
}
for (const [largeur, hauteur, echelle] of [[860, 600, 1], [860, 600, 1.25], [860, 600, 1.5], [1120, 760, 1.75], [1920, 1040, 1], [2560, 1400, 2]]) {
  essai(`rien ne déborde : ${largeur} × ${hauteur} à ${echelle * 100} %`, { date: HIVER, largeur, hauteur, echelle, s: { maj: "disponible", smartcut: "maj" }, horloge: true }, async (p) => {
    await p.evaluate(() => window.__maquette.maj({ phase: "telechargement", fait: 12_600_000, total: 30_000_000 }));
    // Les erreurs les plus longues, avec tous leurs boutons.
    await p.evaluate(() => window.__maquette.modifier((e) => {
      const t = (id, code, erreur) => ({ ...structuredClone(e.transferts[0]), id, lien: "https://www.youtube.com/watch?v=" + id, plateforme: "youtube", moteur: "pc", titre: "Une nuit d'hiver dans la forêt, filmée au téléobjectif", etat: "erreur", code, erreur, creeLe: new Date().toISOString() });
      e.transferts.unshift(t("essaidossi1", "dossier", "Windows bloque l'écriture dans « C:\\Users\\Élodie\\Videos\\AETHRYON ». Choisis un autre dossier."),
        t("essairobot1", "robot", "YouTube demande une vérification : réessaie dans quelques minutes, ou passe par le serveur."),
        t("essaiintern", "interne", "Windows n'a pas son encodeur vidéo : installe le « Pack de fonctionnalités multimédias » de Windows, puis réessaie."));
    }));
    await p.locator('.rang[data-etat="erreur"]').nth(2).waitFor();
    const soucis = [];
    for (const nomPage of PAGES) {
      await onglet(p, nomPage); await p.clock.runFor(400);
      if (nomPage === "Réglages") { await p.locator(".reglages-plus").click(); await p.clock.runFor(200); }
      soucis.push(...await p.evaluate((n) => {
        const L = innerWidth, s = [];
        for (const e of [document.documentElement, document.querySelector(".barre")]) if (e.scrollWidth > e.clientWidth + 1) s.push(`${n} : ${e.className || "page"} ${e.scrollWidth} > ${e.clientWidth}`);
        // Un texte coupé sans points de suspension n'est pas voulu.
        for (const e of document.querySelectorAll(".btn, .onglet, .t2, .t3, h2, .appli-etat")) if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).textOverflow !== "ellipsis" && getComputedStyle(e).display !== "inline") s.push(`${n} : « ${e.textContent.slice(0, 40)} » coupé (${e.scrollWidth} > ${e.clientWidth})`);
        for (const e of document.querySelectorAll("button, input, h1, h2, b")) { const r = e.getBoundingClientRect(); if (r.width && (r.right > L + 1 || r.left < -1)) s.push(`${n} : « ${(e.textContent || e.ariaLabel || "").slice(0, 30)} » dépasse (${Math.round(r.left)}–${Math.round(r.right)})`); }
        // Rien ne recouvre rien dans une ligne.
        for (const ligne of document.querySelectorAll(".rang, .reglage, .appli, .entete, .barre")) {
          const l = [...ligne.querySelectorAll("b, h1, h2, small, .err, .vignette, .rang-site, .rang-mesure, button")].map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
          for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
            const [[a, x], [b, y]] = [l[i], l[j]];
            if (a.contains(b) || b.contains(a)) continue;
            if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) s.push(`${n} : « ${(a.textContent || a.className).slice(0, 26)} » recouvre « ${(b.textContent || b.ariaLabel || b.className).slice(0, 26)} »`);
          }
        }
        return s;
      }, nomPage));
    }
    // Les textes en pixels tombent sur des pixels entiers.
    const nets = await p.evaluate(() => { const s = getComputedStyle(document.documentElement), d = devicePixelRatio; return ["--u", "--i", "--p", "--t2", "--t3"].map((n) => [n, parseFloat(s.getPropertyValue(n)) * d]).filter(([, v]) => Math.abs(v - Math.round(v)) > 0.02); });
    if (nets.length) soucis.push(`pas nets : ${JSON.stringify(nets)}`);
    verifier(soucis.length === 0, `\n    ${soucis.join("\n    ")}`);
  });
}

// ---- Déroulement : six pages à la fois -----------------------------------------------------------------------------
const debut = Date.now();
let rates = 0, k = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (k < essais.length) {
    const [nom, { s, horloge, sansAttente, calmeApres, ...o }, f] = essais[k++];
    let ctx = null;
    try {
      const x = await banc.page(s, { date: horloge || o.date ? o.date ?? ETE : null, ...o });
      ctx = x.ctx;
      await f(x.p);
      if (x.erreurs.length) throw new Error(`console : ${x.erreurs[0]}`);
      console.log(`✓ ${nom}`);
    } catch (e) { rates++; console.log(`✗ ${nom} : ${String(e.message ?? e).split("\nCall log")[0].slice(0, 900)}`); }
    await ctx?.close();
  }
}));
await banc.fermer();
console.log(`${essais.length - rates}/${essais.length} en ${((Date.now() - debut) / 1000).toFixed(1)} s`);
process.exit(rates ? 1 : 0);
