// Pièces d'interface en pixels (ui.css) : bouton, bouton icône, jauge, interrupteur, choix, portrait.
import type { ButtonHTMLAttributes, CSSProperties } from "react";
import type { NomGlyphe } from "./grilles";
import { Icone } from "./Icone";
import { Chouette } from "./Chouette";

type PropsBouton = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "or" | "nu" | "danger"; grand?: boolean; bloc?: boolean; icone?: NomGlyphe };
export function Bouton({ variante, grand, bloc, icone, className = "", children, type = "button", ...r }: PropsBouton) {
  const cls = ["btn", variante && `btn--${variante}`, grand && "btn--grand", bloc && "bloc", className].filter(Boolean).join(" ");
  return <button type={type} className={cls} {...r}>{icone && <Icone nom={icone} />}{children}</button>;
}

/** Bouton d'une seule icône : son nom s'affiche en bulle et se lit au lecteur d'écran. */
export function BoutonIcone({ nom, libelle, variante, className = "", children, ...r }: Omit<PropsBouton, "icone" | "grand" | "bloc"> & { nom: NomGlyphe; libelle: string }) {
  return (
    <button type="button" className={`btn btn--icone ${variante ? `btn--${variante}` : ""} ${className}`} aria-label={libelle} data-bulle={libelle} {...r}>
      <Icone nom={nom} />{children}
    </button>
  );
}

/** Jauge de `n` briques. `p` de 0 à 1 ; `null` : durée inconnue, une vague passe. */
export function Jauge({ p, n = 20, libelle, className = "" }: { p: number | null; n?: number; libelle: string; className?: string }) {
  const pleines = p == null ? 0 : p >= 1 ? n : Math.min(n - 1, Math.round(p * n));
  return (
    <span className={`jauge ${p == null ? "jauge--indet" : ""} ${className}`} role="progressbar" aria-label={libelle} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={p == null ? undefined : Math.round(p * 100)}>
      {Array.from({ length: n }, (_, k) => <i key={k} data-plein={k < pleines ? "" : undefined} style={p == null ? { "--k": k } as CSSProperties : undefined} />)}
    </span>
  );
}

export function Interrupteur({ actif, onChange, libelle, disabled }: { actif: boolean; onChange: (v: boolean) => void; libelle: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={actif} aria-label={libelle} disabled={disabled} className="inter" onClick={() => onChange(!actif)} />;
}

export function Choix<T extends string>({ valeur, options, onChange, libelle }: { valeur: T; options: { id: T; libelle: string; icone?: NomGlyphe }[]; onChange: (v: T) => void; libelle: string }) {
  return (
    <span className="choix" role="radiogroup" aria-label={libelle}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === valeur} tabIndex={o.id === valeur ? 0 : -1} className="btn" onClick={() => onChange(o.id)}
          onKeyDown={(e) => {
            const pas = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!pas) return;
            e.preventDefault();
            const i = (options.findIndex((x) => x.id === valeur) + pas + options.length) % options.length;
            onChange(options[i]!.id);
            (e.currentTarget.parentElement?.children[i] as HTMLElement | undefined)?.focus();
          }}>
          {o.icone && <Icone nom={o.icone} />}{o.libelle}
        </button>
      ))}
    </span>
  );
}

/** Le portrait : la photo choisie, sinon la chouette. `points` = taille d'un point de la chouette. */
export function Portrait({ image, cote, points }: { image: string | null; cote: number; points: string }) {
  return (
    <span className="portrait" style={{ width: cote, height: cote }} aria-hidden="true">
      {image ? <img src={image} alt="" draggable={false} /> : <Chouette vivante={false} points={points} />}
    </span>
  );
}
