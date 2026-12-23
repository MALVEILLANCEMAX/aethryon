// Portraits tout prêts : la chouette en pixels, une humeur et un fond par portrait. Peints en 256 × 256 (12 points d'écran
// par point du dessin), comme la photo d'un utilisateur.
import { figee, type Humeur } from "../pixel/Chouette";

export const COTE = 256;
export const PORTRAITS: { id: string; nom: string; humeur: Humeur; fond: string; sol: string }[] = [
  { id: "nuit", nom: "Nuit", humeur: "neutre", fond: "#1d2436", sol: "#2b3550" },
  { id: "sapin", nom: "Sapin", humeur: "contente", fond: "#1c3a2f", sol: "#28533f" },
  { id: "braise", nom: "Braise", humeur: "concentree", fond: "#5a2219", sol: "#7d3324" },
  { id: "or", nom: "Or", humeur: "joie", fond: "#c2a066", sol: "#a98649" },
  { id: "prune", nom: "Prune", humeur: "clin", fond: "#3c2742", sol: "#553a5d" },
  { id: "lagune", nom: "Lagune", humeur: "curieuse", fond: "#1f4a55", sol: "#2d6572" },
  { id: "neige", nom: "Neige", humeur: "endormie", fond: "#d9e2e4", sol: "#f6f3ea" },
  { id: "rose", nom: "Rose", humeur: "surprise", fond: "#c98a86", sol: "#b06f6b" },
];

export function peindrePortrait(p: (typeof PORTRAITS)[number]): string {
  const c = document.createElement("canvas");
  c.width = c.height = COTE;
  const g = c.getContext("2d")!;
  const u = 12, x0 = (COTE - 20 * u) / 2, y0 = COTE - 20 * u - u;
  g.fillStyle = p.fond;
  g.fillRect(0, 0, COTE, COTE);
  g.fillStyle = p.sol;
  g.fillRect(0, COTE - 4 * u, COTE, 4 * u);
  for (let x = 0; x < COTE; x += 2 * u) g.fillRect(x, COTE - 5 * u, u, u);
  for (const q of figee(p.humeur)) { g.fillStyle = q.c; g.fillRect(x0 + q.x * u, y0 + q.y * u, u, u); }
  return c.toDataURL("image/png");
}

/** Cadrage d'une photo : `zoom` ≥ 1 (1 : la photo remplit juste le carré), `x` et `y` : décalage de son centre, en part du carré. */
export interface Cadre { zoom: number; x: number; y: number }

/** Taille affichée (en part du carré) et décalage permis : la photo couvre toujours tout le carré. */
export function borner(l: number, h: number, c: Cadre): Cadre & { l: number; h: number } {
  const base = Math.min(l, h), pl = (l / base) * c.zoom, ph = (h / base) * c.zoom;
  const mx = (pl - 1) / 2, my = (ph - 1) / 2;
  return { zoom: c.zoom, l: pl, h: ph, x: Math.max(-mx, Math.min(mx, c.x)) + 0, y: Math.max(-my, Math.min(my, c.y)) + 0 };
}

export function decouper(image: HTMLImageElement, cadre: Cadre): string {
  const b = borner(image.naturalWidth, image.naturalHeight, cadre);
  const c = document.createElement("canvas");
  c.width = c.height = COTE;
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(image, (0.5 + b.x - b.l / 2) * COTE, (0.5 + b.y - b.h / 2) * COTE, b.l * COTE, b.h * COTE);
  return c.toDataURL("image/png");
}
