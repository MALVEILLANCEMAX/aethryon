// Mettre à jour et réparer ferment AETHRYON un instant : une conversion en cours serait coupée. On propose d'attendre sa
// fin ; l'opération part alors toute seule.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Dialogue, useToast } from "../pixel/superpositions";
import { Bouton } from "../pixel/ui";
import { messageErreur } from "./api";
import { enCours } from "./conversions";
import { typo } from "./format";
import { useMagasin } from "./magasin";

interface Operation { nom: "Mise à jour" | "Réparation" | "Installation"; faire: () => Promise<unknown> }
const Relance = createContext<{ demander: (o: Operation) => void; /** Ce qui attend la fin des conversions. */ attend: Operation["nom"] | null }>({ demander: () => {}, attend: null });
export const useRelance = () => useContext(Relance);

export function FournisseurRelance({ children }: { children: ReactNode }) {
  const { inst } = useMagasin();
  const toast = useToast();
  const [prevue, setPrevue] = useState<Operation | null>(null);
  const [question, setQuestion] = useState(false);
  const n = inst.transferts.filter(enCours).length;

  const lancer = useCallback((o: Operation) => {
    setPrevue(null);
    setQuestion(false);
    o.faire().catch((e) => toast({ etat: "erreur", titre: `${o.nom} impossible`, texte: messageErreur(e) }));
  }, [toast]);
  const demander = useCallback((o: Operation) => {
    if (n === 0) return lancer(o);
    setPrevue(o);
    setQuestion(true);
  }, [n, lancer]);
  useEffect(() => { if (prevue && n === 0) lancer(prevue); }, [prevue, n, lancer]);

  const valeur = useMemo(() => ({ demander, attend: prevue && !question ? prevue.nom : null }), [demander, prevue, question]);
  return (
    <Relance.Provider value={valeur}>
      {children}
      {prevue && question && (
        <Dialogue titre={typo(n > 1 ? `${n} conversions sont en cours` : "Une conversion est en cours")} onFermer={() => { setPrevue(null); setQuestion(false); }}
          pied={<><Bouton variante="nu" onClick={() => lancer(prevue)}>Maintenant</Bouton><Bouton variante="or" data-focus="" onClick={() => setQuestion(false)}>Quand c'est fini</Bouton></>}>
          <p className="c2">{typo(`AETHRYON doit se fermer un instant, ce qui ${n > 1 ? "les" : "la"} coupe. Il peut attendre la fin.`)}</p>
        </Dialogue>
      )}
    </Relance.Provider>
  );
}
