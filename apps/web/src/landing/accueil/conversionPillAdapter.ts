// Adaptateur : les états RÉELS du convertisseur de l'accueil (son étape, le job d'AETHRYON Tools qu'il suit) traduits
// en données de présentation pour la capsule (ui/pilule/ConversionPill.tsx). Aucune logique de rendu ici, aucune donnée
// inventée : ce qui n'est pas connu reste absent, et la capsule ne montre que ce qu'on lui donne.
//
// ── la progression n'est montrée que là où elle MESURE l'étape ───────────────────────────────────────────────────────
// Le serveur garde, par job, le maximum de ses pourcentages (ytapi/app/jobs.py : max(progress, percent)) : il ne repart
// pas de zéro à chaque étape. Il mesure donc la récupération pendant que le job source télécharge (« downloading »), et
// la conversion pour un job d'export (un job à part, qui a sa propre mesure). Ailleurs (file d'attente, préparation,
// assemblage après le téléchargement, finalisation), aucun pourcentage : seuls les pixels disent que ça travaille.
import type { Preview, ToolsJob } from "../../outils/api.ts";
import { PLATFORM_NAME } from "../../outils/format.ts";
import type { ConversionPhase, ConversionPillData } from "../../ui/pilule/ConversionPill.tsx";
import type { Etape } from "./Convertisseur.tsx";

/** Étape du serveur → phase de la capsule (les noms viennent du service média, comme les libellés de i18n/accueil.ts). */
const PHASE_DU_STAGE: Record<string, ConversionPhase> = {
  queued: "queued", starting: "preparing", downloading: "fetching",
  rendering: "processing", audio: "processing", "gif:palette": "processing", "gif:encode": "processing", clipping: "processing", converting: "processing",
  preview: "finalizing", finalizing: "finalizing",
};

const avec = (p: Preview | null | undefined, plateforme: string | null) => ({
  sourcePlatform: (p?.platform ? PLATFORM_NAME[p.platform] ?? p.platform : null) ?? plateforme ?? undefined,
  mediaTitle: p?.title ?? undefined,
});

function phaseDuJob(job: ToolsJob | null, etape: "source" | "export"): ConversionPhase {
  if (!job) return "preparing"; // la demande part, le serveur n'a pas encore répondu
  if (job.status === "queued") return "queued";
  // Job source fini, export pas encore créé : on prépare la suite ; export fini : le fichier se termine.
  if (job.status === "done") return etape === "source" ? "preparing" : "finalizing";
  return (job.stage && PHASE_DU_STAGE[job.stage]) || (etape === "source" ? "fetching" : "processing");
}

export function versPilule(e: Etape, c: {
  /** Format demandé, en capitales (« MP3 »). */
  format: string;
  /** Plateforme reconnue sur l'appareil (avant même l'aperçu). */
  plateforme: string | null;
  /** Un export suivra-t-il la récupération (autre format que MP4, ou un passage) ? */
  export: boolean;
  /** La dernière conversion a été annulée par l'utilisateur (bouton « Annuler » : job supprimé sur le serveur). */
  annulee: boolean;
  sequence: number;
}): ConversionPillData {
  const base = { jobId: null, sequence: c.sequence, outputFormat: c.format };
  switch (e.k) {
    case "repos":
    case "connexion":
      return { ...base, phase: "idle" };
    case "analyse":
      return { ...base, phase: "analyzing", sourcePlatform: c.plateforme ?? undefined };
    case "apercu":
      return { ...base, ...avec(e.p, c.plateforme), phase: c.annulee ? "cancelled" : "metadata", mediaDuration: e.p.duration ?? undefined };
    case "conversion": {
      const job = e.job;
      const phase = phaseDuJob(job, e.phase);
      // Mesurée : le téléchargement du job source, et la conversion d'un job d'export (pas sa finalisation).
      const mesure = job?.status === "running" && ((e.phase === "export" && phase === "processing") || job.stage === "downloading");
      const p = job?.progress ?? 0;
      const progress = mesure && p > 0 && p < 100 ? p : null;
      return {
        ...base, ...avec(e.p, c.plateforme), jobId: job?.id ?? null, phase, progress,
        step: { index: e.phase === "source" ? 1 : 2, count: c.export ? 2 : 1 },
        canCancel: true,
      };
    }
    case "pret": {
      const ext = e.job.filename?.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toUpperCase();
      return {
        ...base, ...avec(e.p, c.plateforme), jobId: e.job.id, phase: "completed", outputFormat: ext ?? c.format,
        outputSize: e.job.sizeBytes ?? undefined, downloadUrl: e.job.fileUrl ?? undefined,
      };
    }
    case "erreur":
      return { ...base, ...avec(e.p, c.plateforme), phase: "failed", errorMessage: e.message };
  }
}
