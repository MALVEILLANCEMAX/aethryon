// Médias encore gardés sur le serveur pour ce compte (liens ouverts, fichiers importés, exports), avec le temps qu'il
// leur reste. Rien n'est conservé au-delà : la liste vient du serveur qui les garde, pas d'un historique local.
//
// Suppression (2026-10-30, d'après dev_ya-delete-row.mp4 du propriétaire) : la corbeille transforme la ligne en capsule
// « supprimé · Annuler ». Supprimer un média supprime AUSSI ses exports, et c'est définitif côté serveur ; la suppression
// ne part donc qu'à la fin de la période d'annulation (outils/suppressions.ts) : « Annuler » est une vraie annulation,
// le fichier n'a jamais quitté le serveur. Le compteur du titre est celui des lignes affichées.
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import { IconDownload, IconFilm } from "../ui/Icon.tsx";
import { BoutonSupprimer, CompteurAnime, LigneSupprimable, ListeSupprimable } from "../ui/suppression/LigneSupprimable.tsx";
import { compte, phaseDe } from "../ui/suppression/machine.ts";
import { useSuppressions } from "../ui/suppression/useSuppressions.ts";
import type { ToolsJob } from "./api.ts";
import { bytes, duration, PLATFORM_NAME, remaining } from "./format.ts";
import { IconUpload, IconWave } from "./icons.tsx";
import { adaptateurMedias } from "./suppressions.ts";

const OP: Record<string, string> = { video: "Vidéo", audio: "Son", gif: "GIF", compress: "Compressé" };

/** Format lisible (MP4, MP3…) tiré du nom du fichier : deux conversions d'un même lien se distinguent. */
function formatOf(j: ToolsJob): string | null {
  const m = /\.([a-z0-9]{2,4})$/i.exec(j.filename ?? j.upload?.name ?? "");
  return m ? m[1]!.toUpperCase() : null;
}

const titreDe = (j: ToolsJob) => j.title ?? j.upload?.name ?? "Média";

export function Recents({ items, loading, reload, keepH, keepMaxH }: { items: ToolsJob[] | null; loading: boolean; reload(): Promise<void>; keepH: number; keepMaxH: number }) {
  const s = useSuppressions(adaptateurMedias(() => { void reload(); }));
  const sources = (items ?? []).filter((j) => j.kind !== "derive" && (j.status !== "error" || j.kind === "upload"));
  const exportsOf = (id: string) => (items ?? []).filter((j) => j.kind === "derive" && j.derive?.sourceId === id && j.status === "done"
    && j.derive?.op !== "echantillon" && j.derive?.op !== "apercu");
  // Les données font foi : l'état d'un élément qu'elles n'ont plus est oublié (sauf pendant sa sortie).
  const presents = useMemo(() => (items ?? []).map((j) => j.id).join(" "), [items]);
  useEffect(() => { if (items) s.controleur.synchroniser(new Set(presents ? presents.split(" ") : [])); }, [presents, items, s.controleur]);
  // Retour sur l'onglet : la liste est relue (un média créé ailleurs — Studio, bot Discord, extension — y entre, animé).
  const relire = useRef(reload);
  relire.current = reload;
  useEffect(() => {
    const vue = () => { if (document.visibilityState === "visible") void relire.current(); };
    document.addEventListener("visibilitychange", vue);
    return () => document.removeEventListener("visibilitychange", vue);
  }, []);
  // Une ligne en période d'annulation garde sa place et compte ; elle quitte la liste quand sa suppression est faite.
  const lignes = sources.filter((j) => compte(phaseDe(s.etats, j.id)));

  return (
    <section aria-labelledby="outils-recents" className="section-pearl outils-recents" data-recents="">
      <div className="container-site">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="outils-recents" className="outils-h2">Tes médias{items ? <CompteurAnime valeur={lignes.length} /> : null}</h2>
          <p className="text-[14px] text-muted">Gardés {keepH}&nbsp;h après ta dernière action, {keepMaxH}&nbsp;h au plus.</p>
        </div>
        {loading && !items ? <div className="recent-skeleton" aria-busy="true" /> : (
          <div className="recents-carte">
            <ListeSupprimable annonce={s.annonce} label="Tes médias"
              vide={<p className="recent-empty">Rien pour l'instant&nbsp;: colle un lien ou importe un fichier pour commencer.</p>}>
              {lignes.map((j) => {
                const uploading = j.kind === "upload" && j.stage === "uploading";
                const working = !uploading && (j.status === "queued" || j.status === "running");
                const done = j.status === "done";
                const outs = exportsOf(j.id);
                const titre = titreDe(j);
                return (
                  <LigneSupprimable key={j.id} id={j.id} libelle={titre} controleur={s.controleur} etat={s.etats.get(j.id)}
                    className={uploading ? "recent is-paused" : "recent"} data-recent={j.status ?? ""}
                    message={outs.length ? <><span className="sl-message-nom" title={titre}>{titre}</span><span className="sl-message-verbe">supprimé</span><span className="sl-message-suite">{`, avec ${outs.length === 1 ? "son export" : `ses ${outs.length} exports`}`}</span></> : undefined}>
                    <div className="recent-main">
                      <span className="recent-ico" aria-hidden="true">{uploading ? <IconUpload size={18} /> : j.media && !j.media.has_video ? <IconWave size={18} /> : <IconFilm size={18} />}</span>
                      <div className="min-w-0">
                        <p className="recent-title" title={titre}>{titre}</p>
                        <p className="recent-meta">
                          {PLATFORM_NAME[j.platform ?? ""] ?? j.platform}
                          {formatOf(j) ? ` · ${formatOf(j)}` : ""}
                          {j.media?.duration ? ` · ${duration(j.media.duration)}` : ""}
                          {j.sizeBytes ? ` · ${bytes(j.sizeBytes)}` : ""}
                          {uploading ? " · envoi interrompu" : working ? ` · en préparation ${Math.round(j.progress ?? 0)} %` : ""}
                          {j.status === "error" ? ` · ${j.message ?? "échec"}` : ""}
                          {done && j.expiresAt ? ` · ${remaining(j.expiresAt)}` : ""}
                        </p>
                      </div>
                      <div className="recent-actions">
                        {(done || working || uploading) && <Link to={`/outils/studio/${encodeURIComponent(j.id)}`} className="recent-open">{uploading ? "Reprendre" : "Ouvrir"}</Link>}
                        <BoutonSupprimer />
                      </div>
                    </div>
                    {outs.length > 0 && (
                      <ul className="recent-outs" aria-label="Exports">
                        {outs.map((o) => (
                          <li key={o.id} className="recent-out">
                            <span className="recent-out-kind">{OP[String(o.derive?.op)] ?? "Export"}</span>
                            <span className="truncate">{o.filename}</span>
                            <span className="recent-out-size tabular">{bytes(o.sizeBytes)}</span>
                            {o.fileUrl && <a href={o.fileUrl} download className="recent-dl" aria-label={`Télécharger ${o.filename ?? ""}`}><IconDownload size={17} /></a>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </LigneSupprimable>
                );
              })}
            </ListeSupprimable>
          </div>
        )}
      </div>
    </section>
  );
}
