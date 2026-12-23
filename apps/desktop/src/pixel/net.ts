// Netteté des pixels : un point du dessin fait un nombre ENTIER de pixels de l'écran, quelle que soit l'échelle de
// Windows (100, 125, 150, 175 %…). Les tailles sont posées en variables CSS sur <html> :
//   --u   point de la scène et de la chouette (≈ 3 px)      --i   point des icônes et des cadres (≈ 2 px)
//   --p   point fin (≈ 1 px) : boutons de la fenêtre
//   --t1  petit texte pixel (≈ 11 px)   --t2  texte pixel (≈ 16 à 22 px)   --t3  titre pixel (≈ 33 px)
// La police pixel (Departure Mono) est dessinée sur 11 points : elle n'est nette qu'aux multiples de 11 pixels d'écran.
// Quand aucun multiple ne tombe près de 11 px (écran à 125 %), le petit texte passe à Geist Mono : jamais de flou.

/** Taille CSS d'un point d'environ `px` pixels CSS, arrondie à un nombre entier de pixels d'écran. */
export const net = (px: number, dpr: number) => Math.max(1, Math.round(px * dpr)) / dpr;

/** Taille CSS nette de la police pixel la plus proche de `px`, entre `min` et `max` ; null si aucune n'y tombe. */
export function police(px: number, min: number, max: number, dpr: number): number | null {
  let choix: number | null = null;
  for (let n = 1; n <= 24; n++) {
    const t = (n * 11) / dpr;
    if (t < min || t > max) continue;
    if (choix == null || Math.abs(t - px) < Math.abs(choix - px)) choix = t;
  }
  return choix;
}

export function mesures(dpr: number) {
  const t1 = police(11, 10.4, 14.7, dpr);
  return {
    "--u": `${net(3, dpr)}px`,
    "--i": `${net(2, dpr)}px`,
    "--p": `${net(1, dpr)}px`,
    "--t1": `${t1 ?? 11.5}px`,
    "--f1": t1 ? "var(--f-pixel)" : "var(--f-mono)",
    "--t2": `${police(17, 14, 22.1, dpr) ?? 17}px`,
    "--t3": `${police(33, 26, 38, dpr) ?? 33}px`,
  };
}

/** Pose les mesures, et les refait quand la fenêtre change d'écran (l'échelle change). */
export function demarrerNettete(): void {
  const poser = () => {
    const dpr = window.devicePixelRatio || 1;
    for (const [k, v] of Object.entries(mesures(dpr))) document.documentElement.style.setProperty(k, v);
    window.matchMedia(`(resolution: ${dpr}dppx)`).addEventListener("change", poser, { once: true });
  };
  poser();
}
