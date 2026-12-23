// Espace › AETHRYON Tools : une tuile sobre qui mène aux outils — la tuile du produit (celle de l'accueil), une ligne, une
// action en pilule —, avec les médias encore gardés sur le serveur (lus dans /api/outils/medias ; absente si les outils
// ne sont pas ouverts sur ce serveur).
import { useResource } from "../../lib/store.ts";
import type { ToolsJob } from "../../outils/api.ts";
import { remaining } from "../../outils/format.ts";
import { ButtonLink } from "../../ui/Button.tsx";
import { IconArrowRight } from "../../ui/Icon.tsx";
import { IconeProduit } from "../../ui/brand/IconeProduit.tsx";

export function OutilsBand() {
  const res = useResource<{ items: ToolsJob[] }>("/api/outils/medias", 30_000);
  if (res.error?.status === 404) return null;
  const sources = (res.data?.items ?? []).filter((j) => j.kind !== "derive" && j.status === "done");
  const last = sources[0];
  return (
    <section className="es-tuile es-outils" aria-labelledby="outils-band-title" data-outils-band="">
      <IconeProduit produit="tools" size={44} />
      <div className="es-outils-texte">
        <h2 id="outils-band-title" className="es-carte-titre">AETHRYON Tools</h2>
        <p className="es-note">
          {sources.length
            ? `${sources.length === 1 ? "1 média gardé" : `${sources.length} médias gardés`}${last?.expiresAt ? ` · le dernier ${remaining(last.expiresAt)}` : ""}.`
            : "Couper, recadrer, extraire le son, faire un GIF, compresser."}
        </p>
      </div>
      <ButtonLink to={last ? `/outils/studio/${encodeURIComponent(last.id)}` : "/outils"} variant="secondary" size="sm" trailing={<IconArrowRight size={16} />}>
        {last ? "Reprendre" : "Ouvrir Tools"}
      </ButtonLink>
    </section>
  );
}
