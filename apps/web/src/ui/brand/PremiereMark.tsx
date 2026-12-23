// Icône du logiciel « AETHRYON pour Premiere Pro » : depuis le 2026-10-29, la tuile « premiere » de la famille
// (TuileProduit.tsx) — la tête maître exacte au-dessus d'une piste de montage, dans la même matière que les quatre
// autres. Identité propre à AETHRYON : ni violet, ni lettres « Pr », ni rien qui imite l'icône d'Adobe
// (docs/MARQUES.md) ; le nom « Premiere Pro » reste toujours en texte, à côté.
import { cn } from "../../lib/cn.ts";
import { IconeProduit } from "./IconeProduit.tsx";

export function PremiereMark({ size = 44, label, className }: { size?: number; label?: string; className?: string }) {
  return <span className={cn("inline-flex shrink-0", className)} data-premiere-mark=""><IconeProduit produit="premiere" size={size} label={label} /></span>;
}
