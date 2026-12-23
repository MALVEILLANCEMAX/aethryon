// Une conversion finit pendant que tu regardes une autre page : un avis le dit. Sur l'accueil, la ligne le montre déjà.
import { useEffect, useRef } from "react";
import { useMagasin } from "./magasin";
import { useToast } from "../pixel/superpositions";

export function useAvisTransferts(): void {
  const { inst, section, aller } = useMagasin();
  const toast = useToast();
  const vus = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const avant = vus.current;
    vus.current = new Map(inst.transferts.map((t) => [t.id, t.etat]));
    if (!avant || section === "accueil") return;
    for (const t of inst.transferts) {
      const e = avant.get(t.id);
      if (!e || e === t.etat || e === "pret" || e === "erreur") continue;
      const nom = t.titre ?? t.fichierAttendu ?? undefined;
      const action = { libelle: "Voir", faire: () => aller("accueil") };
      if (t.etat === "pret") toast({ etat: "ok", titre: "Conversion finie", texte: nom, action });
      else if (t.etat === "erreur" && t.code !== "annule") toast({ etat: "erreur", titre: "Conversion impossible", texte: t.erreur ?? nom, action });
    }
  }, [inst.transferts, section, aller, toast]);
}
