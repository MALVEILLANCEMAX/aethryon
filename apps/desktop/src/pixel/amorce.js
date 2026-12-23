// Lu avant les feuilles de style, dans chaque page : thème, décor de Noël et netteté des pixels dès la première image.
// La petite fenêtre (<html data-petite> : maj.html, AETHRYON Setup) reste toujours de nuit : celle du setup recouvre celle du
// logiciel, elles doivent se ressembler. Script à part (la CSP refuse le code en ligne). Mêmes dates que web/src/noel/amorce.js (essai : noel.test.ts).
(function () {
  var el = document.documentElement;
  try {
    var t = localStorage.getItem("aethryon:theme");
    if (!t) {
      // Première ouverture de la V3 : un ancien thème clair devient « Jour », tous les autres « Nuit ».
      var ancien = JSON.parse(localStorage.getItem("aethryon.apparence.v1") || "{}").actif;
      t = ancien === "ivory" || ancien === "aurora" || ancien === "paper" ? "jour" : "nuit";
    }
    if (t === "jour" && !el.hasAttribute("data-petite")) el.setAttribute("data-theme", "jour");
    var n = Date.now();
    if (n >= +new Date(2026, 11, 1) && n < +new Date(2027, 0, 7) && localStorage.getItem("aethryon:noel") !== "non") el.setAttribute("data-saison", "noel");
  } catch (e) { /* stockage illisible : la nuit, sans décor */ }
})();
