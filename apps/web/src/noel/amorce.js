// Décor de Noël : posé AVANT le premier rendu (aucun flash), à la suite du démarrage du thème, dans le même fichier externe
// (vite.config.ts ; CSP script-src 'self'). Seule source des dates : du 1er décembre 2026 au 6 janvier 2027 compris, à
// l'heure de l'appareil ; ensuite le décor disparaît tout seul. Pour l'an prochain : changer ces deux dates.
// <html data-saison="noel"> : décor affiché ; "noel-coupe" : période en cours, mais coupé sur cet appareil (menu du thème).
(() => {
  const t = Date.now();
  if (t < +new Date(2026, 11, 1) || t >= +new Date(2027, 0, 7)) return;
  let coupe = false;
  try { coupe = localStorage.getItem("aethryon:noel") === "non"; } catch { /* stockage refusé : décor affiché */ }
  document.documentElement.setAttribute("data-saison", coupe ? "noel-coupe" : "noel");
})();
