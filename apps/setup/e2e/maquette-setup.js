// Maquette de l'API Tauri d'AETHRYON Setup pour les captures Playwright. Elle REJOUE des données produites par le
// vrai moteur Rust sur un système factice (moteur/examples/instantanes.rs) : textes, étapes, durées et octets sont
// ceux du moteur. window.__SCENARIO__ = { etat, avancements, medias, pause } ; les appels de la page sont notés dans
// window.__APPELS__. `etat.automatique` : la suite part toute seule, comme avec --mettre-a-jour.
(function () {
  const S = window.__SCENARIO__;
  const appels = (window.__APPELS__ = []);
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  const noter = (nom, r) => async (...a) => { appels.push([nom, ...a]); return r; };
  let ecouteur = () => {};
  async function rejouer() {
    const liste = S.avancements;
    for (let i = 0; i < liste.length; i++) {
      ecouteur(liste[i]);
      if (S.pause != null && i >= S.pause) return new Promise(() => {}); // figé pour la capture
      await attendre(12);
    }
    return liste[liste.length - 1];
  }
  window.__MAQUETTE_SETUP__ = {
    suivre: async (f) => { ecouteur = f; },
    etatInitial: async () => S.etat,
    detecter: async () => { await attendre(300); return S.etat.detection; },
    choisirDossier: noter("choisirDossier", "D:\\Médias"),
    choisirPremiere: noter("choisirPremiere", null),
    espaceLibre: async () => S.etat.detection.espaceLibre,
    lancer: async (...a) => { appels.push(["lancer", ...a]); return rejouer(); },
    annuler: noter("annuler"),
    inventaireMedias: async () => S.medias || [0, 0],
    desinstaller: async (...a) => { appels.push(["desinstaller", ...a]); return rejouer(); },
    ouvrir: noter("ouvrir"),
    fenetre: noter("fenetre"),
    pret: async () => { window.__PRET__ = true; if (S.etat.automatique) rejouer(); },
  };
})();
