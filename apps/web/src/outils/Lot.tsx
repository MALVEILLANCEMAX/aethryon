// « Plusieurs liens » (sous l'entrée de Tools) : coller jusqu'à dix liens, voir ce que chacun contient avant de dépenser
// quoi que ce soit, convertir à la suite, relancer seulement ce qui a échoué. La file est dans lot.ts.
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { cn } from "../lib/cn.ts";
import { probeLink } from "../lib/probe.ts";
import { invalidate } from "../lib/store.ts";
import { Icone } from "../ui/egide/Egide.tsx";
import { deriveJob, getInfo, openSource, preview, waitJob } from "./api.ts";
import { choixSource } from "./choix.ts";
import { exportBody, initialEdit } from "./edit.ts";
import { bytes, duration, PLATFORM_NAME } from "./format.ts";
import { Lot as File, LOT_MAX, lireLiens, type LigneLot, type ServeurLot } from "./lot.ts";

const SERVEUR: ServeurLot = {
  reconnaitre: (url) => { const p = probeLink(url); return p.state === "ok" ? { ok: true } : { ok: false, message: p.state === "refus" ? p.message : "Ligne vide." }; },
  apercu: (url) => preview(url),
  ouvrir: (url, p) => { const e = p.entries?.[0]; return openSource({ url, ...choixSource(e ? { ...p, ...e } as typeof p : p), ...(e ? { index: e.index ?? 1 } : {}) }); },
  infos: (id) => getInfo(id),
  // Le son en entier : sans bornes, l'éditeur s'arrêterait à la limite d'une vidéo exportée.
  mp3: (id, info) => deriveJob(id, exportBody("audio", { ...initialEdit(info, null), start: 0, end: info.duration }, info)),
  attendre: (id, suivi, signal) => waitJob(id, suivi, signal),
  pause: (ms, signal) => new Promise((ok, ko) => {
    const m = window.setTimeout(ok, ms);
    signal.addEventListener("abort", () => { window.clearTimeout(m); ko(new DOMException("annulé", "AbortError")); }, { once: true });
  }),
};

const pluriel = (n: number, un: string, des: string) => `${n} ${n > 1 ? des : un}`;

function Etat({ l }: { l: LigneLot }) {
  switch (l.etat) {
    case "a-verifier": return <>en attente de lecture</>;
    case "verification": return <>lecture…</>;
    case "prete": return <>{[PLATFORM_NAME[l.apercu?.platform ?? ""] ?? l.apercu?.platform, l.apercu?.duration ? duration(l.apercu.duration) : null].filter(Boolean).join(" · ")}</>;
    case "attente": return <>{l.source ? "média récupéré, MP3 en attente" : "en attente"}</>;
    case "encours": return <>{l.progres && l.progres < 100 ? `conversion ${Math.round(l.progres)} %` : "conversion…"}</>;
    case "faite": return <>prêt · {bytes(l.resultat?.sizeBytes)}</>;
    default: return <>{l.message}</>;
  }
}

export function Lot({ signedIn, remaining, onFini }: { signedIn: boolean; remaining: number | null; onFini(): void }) {
  const id = useId();
  const file = useMemo(() => new File(SERVEUR), []);
  const e = useSyncExternalStore(file.abonner, file.lire, file.lire);
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const liens = useMemo(() => lireLiens(texte), [texte]);
  useEffect(() => () => file.effacer(), [file]);
  // Quota et liste « Tes médias » relus quand une série se termine.
  useEffect(() => { if (e.phase === "fini") { invalidate("/api/me"); onFini(); } }, [e.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // Une série en cours s'arrête avec la page : le navigateur prévient avant de la quitter.
  useEffect(() => {
    if (e.phase !== "conversion") return;
    const f = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [e.phase]);

  if (!ouvert) return <button type="button" className="lot-ouvrir" data-lot-ouvrir="" onClick={() => setOuvert(true)}><Icone nom="lien" taille="s" />Convertir plusieurs liens</button>;

  const choisies = file.aConvertir(), echecs = file.aRelancer();
  const cout = file.cout(e.phase === "fini" ? echecs : choisies);
  const tropCher = remaining !== null && cout > remaining;
  const faites = e.lignes.filter((l) => l.etat === "faite").length;
  return (
    <section className="lot intake-card" aria-labelledby={`${id}-t`} data-lot={e.phase}>
      <div className="lot-tete">
        <h2 id={`${id}-t`} className="lot-titre">Plusieurs liens</h2>
        {e.phase !== "conversion" && <button type="button" className="lot-lien" onClick={() => { file.effacer(); if (e.phase === "saisie") setOuvert(false); }}>{e.phase === "saisie" ? "Fermer" : "Recommencer"}</button>}
      </div>

      {e.phase === "saisie" && (signedIn ? (
        <form className="lot-saisie" onSubmit={(ev) => { ev.preventDefault(); void file.verifier(texte); }}>
          <label htmlFor={`${id}-l`} className="lot-note">Un lien par ligne, {LOT_MAX} au plus.</label>
          <textarea id={`${id}-l`} className="lot-champ" rows={5} spellCheck={false} autoComplete="off" value={texte} onChange={(ev) => setTexte(ev.target.value)} placeholder={"https://…\nhttps://…"} />
          <button type="submit" className="intake-btn" disabled={!liens.length}>{liens.length ? `Vérifier ${pluriel(Math.min(liens.length, LOT_MAX), "lien", "liens")}` : "Vérifier"}</button>
        </form>
      ) : (
        <div className="lot-saisie">
          <p className="lot-note">Connecte-toi pour convertir plusieurs liens à la suite.</p>
          <Link to="/connexion?suite=%2Foutils" className="intake-btn">Se connecter</Link>
        </div>
      ))}

      {e.lignes.length > 0 && (
        <ol className="lot-liste">
          {e.lignes.map((l) => {
            const nom = l.apercu?.title ?? l.url.replace(/^https?:\/\/(www\.)?/, "");
            return (
              <li key={l.id} className="lot-ligne" data-etat={l.etat}>
                {e.phase === "choix" && l.etat === "prete"
                  ? <label className="lot-case"><input type="checkbox" checked={l.retenue} onChange={() => file.basculer(l.id)} /><span className="sr-only">Convertir {nom}</span></label>
                  : <span className="lot-point" aria-hidden="true" />}
                <div className="lot-texte">
                  <p className={cn("lot-nom", !l.retenue && e.phase === "choix" && "est-exclu")} title={nom}>{nom}</p>
                  <p className="lot-etat"><Etat l={l} /></p>
                </div>
                {l.etat === "faite" && l.resultat?.fileUrl && <a href={l.resultat.fileUrl} download className="lot-action" aria-label={`Télécharger ${nom}`}><Icone nom="importer" /></a>}
                {l.etat === "echec" && e.phase === "fini" && <button type="button" className="lot-action" aria-label={`Relancer ${nom}`} onClick={() => void file.relancer(l.id)}><Icone nom="actualiser" /></button>}
              </li>
            );
          })}
        </ol>
      )}
      {e.enTrop > 0 && <p className="lot-note">{pluriel(e.enTrop, "lien de trop, laissé", "liens de trop, laissés")} de côté : {LOT_MAX} par série.</p>}
      {e.arret && <p className="intake-error" role="alert">{e.arret}</p>}

      {e.phase === "choix" && (
        <div className="lot-pied">
          <div className="lot-formats" role="radiogroup" aria-label="Format">
            {(["mp4", "mp3"] as const).map((f) => <button key={f} type="button" role="radio" aria-checked={e.format === f} onClick={() => file.choisirFormat(f)}>{f.toUpperCase()}</button>)}
          </div>
          <button type="button" className="intake-btn" data-lot-convertir="" disabled={!choisies.length || tropCher} onClick={() => void file.convertir()}>Convertir {pluriel(choisies.length, "média", "médias")}</button>
          <p className="lot-note">{tropCher ? `Il te reste ${pluriel(remaining!, "conversion", "conversions")} aujourd'hui : décoche des lignes.` : `${pluriel(cout, "conversion", "conversions")} du jour${remaining !== null ? `, il t'en reste ${remaining}` : ""}.`}</p>
        </div>
      )}
      {e.phase === "conversion" && (
        <div className="lot-pied">
          <p className="lot-note" role="status">{pluriel(faites, "fichier prêt", "fichiers prêts")}. Garde cette page ouverte.</p>
          <button type="button" className="intake-btn intake-btn-ghost" onClick={() => file.arreter()}>Arrêter la série</button>
        </div>
      )}
      {e.phase === "fini" && (
        <div className="lot-pied">
          <p className="lot-note" role="status">{pluriel(faites, "fichier prêt", "fichiers prêts")}{echecs.length ? `, ${pluriel(echecs.length, "reste", "restent")} à faire${cout < echecs.length ? " (un média déjà récupéré ne recompte pas)" : ""}` : ""}.</p>
          {echecs.length > 0 && <button type="button" className="intake-btn" data-lot-relancer="" disabled={tropCher} onClick={() => void file.relancer()}>Relancer {echecs.length > 1 ? `les ${echecs.length} restants` : "le dernier"}</button>}
        </div>
      )}
    </section>
  );
}
