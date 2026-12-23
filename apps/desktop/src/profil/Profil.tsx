// Ton profil : une photo (ou un portrait de chouette), un nom, et le compte AETHRYON. Photo et nom restent sur ce PC.
import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from "react";
import { api, messageErreur } from "../lib/api";
import { definirCompte, useCompte } from "../lib/compte";
import { heureCourte, typo } from "../lib/format";
import { definirProfil, useProfil } from "../lib/local";
import { copier } from "../lib/magasin";
import type { EtatCompte, Profil as TProfil } from "../lib/types";
import { Icone } from "../pixel/Icone";
import { Dialogue, useToast } from "../pixel/superpositions";
import { Bouton, Portrait } from "../pixel/ui";
import { borner, decouper, peindrePortrait, PORTRAITS, type Cadre } from "./portraits";

const FIN_CODE: Record<string, string> = { refuse: "Liaison refusée sur le site.", expire: "Le code a expiré.", "deja-utilise": "Ce code a déjà servi.", erreur: "La liaison n'a pas abouti." };

function Cadrage({ image, onAnnuler, onGarder }: { image: HTMLImageElement; onAnnuler: () => void; onGarder: (png: string) => void }) {
  const [c, setC] = useState<Cadre>({ zoom: 1, x: 0, y: 0 });
  const depart = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const b = borner(image.naturalWidth, image.naturalHeight, c);
  const bouger = (e: PE<HTMLDivElement>) => {
    const d = depart.current;
    if (!d) return;
    const cote = e.currentTarget.clientWidth;
    const n = borner(image.naturalWidth, image.naturalHeight, { zoom: c.zoom, x: d.x + (e.clientX - d.px) / cote, y: d.y + (e.clientY - d.py) / cote });
    setC({ zoom: n.zoom, x: n.x, y: n.y });
  };
  const zoomer = (z: number) => setC((v) => { const n = borner(image.naturalWidth, image.naturalHeight, { ...v, zoom: Math.max(1, Math.min(4, z)) }); return { zoom: n.zoom, x: n.x, y: n.y }; });
  return (
    <div className="cadrage">
      <div className="cadrage-carre" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); depart.current = { px: e.clientX, py: e.clientY, x: b.x, y: b.y }; }} onPointerMove={bouger}
        onPointerUp={() => { depart.current = null; }} onPointerCancel={() => { depart.current = null; }} onWheel={(e) => zoomer(c.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))}>
        <img src={image.src} alt="" draggable={false} style={{ width: `${b.l * 100}%`, height: `${b.h * 100}%`, left: `${(0.5 + b.x - b.l / 2) * 100}%`, top: `${(0.5 + b.y - b.h / 2) * 100}%` }} />
      </div>
      <input type="range" className="glissiere" min={1} max={4} step={0.02} value={c.zoom} aria-label="Zoom" onChange={(e) => zoomer(Number(e.target.value))} />
      <p className="c2">Glisse la photo pour la cadrer.</p>
      <span className="cadrage-pied"><Bouton variante="nu" onClick={onAnnuler}>Annuler</Bouton><Bouton variante="or" data-focus="" onClick={() => onGarder(decouper(image, c))}>Garder</Bouton></span>
    </div>
  );
}

function Compte() {
  const e = useCompte();
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const faire = async (f: () => Promise<EtatCompte>) => {
    setOccupe(true);
    try { definirCompte(await f()); } catch (x) { toast({ etat: "erreur", titre: "Compte non relié", texte: messageErreur(x) }); }
    setOccupe(false);
  };
  if (!e) return null;
  const a = e.appairage, attente = a?.etat === "en-attente" || a?.etat === "autorise";
  if (e.relie) {
    return (
      <div className="compte">
        <Icone nom="coche" className="or" />
        <span className="grow"><b>{typo(e.compte?.nom || "Compte relié")}</b><small className="c2 coupe">{e.compte?.email}</small></span>
        <Bouton variante="nu" disabled={occupe} onClick={() => void faire(api.compteDeconnecter)}>Se déconnecter</Bouton>
      </div>
    );
  }
  if (a && attente) {
    return (
      <div className="compte compte--code" aria-live="polite">
        <p className="c2">{typo("Vérifie que ton navigateur montre ce code, puis accepte.")}</p>
        <p className="t3" aria-label={`Code : ${a.codeUtilisateur.split("").join(" ")}`}>{a.codeUtilisateur}</p>
        <p className="c3">{typo(`Valable jusqu'à ${heureCourte(a.expireLe)}`)}</p>
        <span className="cadrage-pied"><Bouton variante="nu" disabled={occupe} onClick={() => void faire(api.compteAnnuler)}>Annuler</Bouton><Bouton icone="lien" onClick={() => void copier(a.url).then((ok) => ok && toast({ etat: "ok", titre: "Adresse copiée" }))}>Copier l'adresse</Bouton></span>
      </div>
    );
  }
  return (
    <div className="compte">
      <Icone nom="serveur" className="c2" />
      <span className="grow"><b>Compte AETHRYON</b><small className={a ? "err" : "c2"}>{typo(a ? FIN_CODE[a.etat] ?? "La liaison n'a pas abouti." : "Facultatif : il sert à convertir par le serveur.")}</small></span>
      <Bouton disabled={occupe} onClick={() => void faire(api.compteRelier)}>{a ? "Recommencer" : "Relier"}</Bouton>
    </div>
  );
}

export function Profil({ onFermer }: { onFermer: () => void }) {
  const profil = useProfil();
  const toast = useToast();
  const [nom, setNom] = useState(profil.nom ?? "");
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [choix, setChoix] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  const portraits = useMemo(() => (choix ? PORTRAITS.map((p) => ({ ...p, image: peindrePortrait(p) })) : []), [choix]);

  const garder = async (f: () => Promise<TProfil>) => {
    try { definirProfil(await f()); return true; } catch (e) { toast({ etat: "erreur", titre: "Profil non enregistré", texte: messageErreur(e) }); return false; }
  };
  const ouvrir = (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => setPhoto(img);
    img.onerror = () => { URL.revokeObjectURL(url); toast({ etat: "erreur", titre: "Image illisible", texte: "Choisis une photo JPG, PNG ou WebP." }); };
    img.src = url;
  };
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.src); }, [photo]);
  const enregistrerNom = () => { const n = nom.trim(); if (n !== (profil.nom ?? "")) void garder(() => api.profilEnregistrer(n, null)); };

  return (
    <Dialogue titre={photo ? "Cadrer la photo" : "Ton profil"} onFermer={() => { enregistrerNom(); onFermer(); }} pied={photo ? undefined : <Bouton variante="or" onClick={() => { enregistrerNom(); onFermer(); }}>Terminé</Bouton>}>
      {photo ? <Cadrage image={photo} onAnnuler={() => setPhoto(null)} onGarder={(png) => void garder(() => api.profilEnregistrer(null, png)).then((ok) => { if (ok) setPhoto(null); })} /> : (
        <>
          <div className="profil">
            <span className="profil-cadre">
              <button type="button" className="profil-portrait" aria-label="Changer de photo" data-bulle="Changer de photo" onClick={() => fichier.current?.click()}><Portrait image={profil.image} cote={96} points="calc(2 * var(--i))" /></button>
              {profil.image && <button type="button" className="profil-retirer" aria-label="Retirer la photo" data-bulle="Retirer la photo" onClick={() => void garder(api.profilImageRetirer)}><Icone nom="croix" points="var(--p)" /></button>}
            </span>
            <div className="profil-corps">
              <label className="champ"><Icone nom="toi" /><input type="text" value={nom} maxLength={32} placeholder="Ton nom" aria-label="Ton nom" data-focus="" onChange={(e) => setNom(e.target.value)} onBlur={enregistrerNom} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
              <span className="profil-boutons">
                <Bouton icone="image" onClick={() => fichier.current?.click()}>Photo</Bouton>
                <Bouton icone="toi" aria-pressed={choix} onClick={() => setChoix((x) => !x)}>Chouette</Bouton>
              </span>
            </div>
            <input ref={fichier} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" onChange={(e) => { ouvrir(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {choix && <div className="portraits" role="group" aria-label="Portraits">{portraits.map((p) => <button key={p.id} type="button" aria-label={p.nom} data-bulle={p.nom} aria-pressed={p.image === profil.image} onClick={() => void garder(() => api.profilEnregistrer(null, p.image))}><img src={p.image} alt="" draggable={false} /></button>)}</div>}
          <div className="sep" />
          <Compte />
        </>
      )}
    </Dialogue>
  );
}
