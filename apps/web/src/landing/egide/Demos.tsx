// Démonstrations de « Partout où tu es » (« Pixel Atelier », 2026-11-17 ; remplacent les maquettes de « Le Passage »).
// Chaque produit est montré en TROIS étapes de son vrai usage, nommées sous la démonstration (Stations.tsx) : on peut les
// rejouer ou cliquer une étape. Formes simples (HTML + CSS, aucune image ni logo de tiers) ; l'état vient de deux
// attributs, data-e1 (étape 2 atteinte) et data-e2 (étape 3) : des transitions de transform et d'opacité, rien d'autre.
// Le HTML pré-rendu et le mouvement réduit montrent directement la dernière étape.
//
// Fidélité : rien n'est montré que le produit ne fait pas. SmartCut rejoue un VRAI passage analysé par son moteur
// (demo-smartcut.gen.ts : 40 s, 15 coupes, 0:40 → 0:33) : les silences repérés se referment, image et son ensemble.
// Décor : cachées aux lecteurs d'écran (le texte du panneau et les boutons d'étape disent tout).
import type { ReactNode } from "react";
import { useT } from "../../i18n/accueil.ts";
import { Icone } from "../../ui/egide/Egide.tsx";
import { ChouettePixel } from "../accueil/ChouettePixel.tsx";
import { SC, SC_SEGMENTS } from "./demo-smartcut.gen.ts";

export type DemoId = "desktop" | "extension" | "premiere" | "smartcut" | "iphone" | "discord" | "tools";

/** La marque dans les démonstrations : la chouette pixel, figée, et le nom en pixel. */
const Marque = () => <span className="dm-marque"><ChouettePixel taille={20} vivante={false} className="ac-chouette--avatar" />AETHRYON</span>;
const Ok = () => <i className="dm-ok" aria-hidden="true" />;

/** La lune en pixels du logiciel : 22 points de rayon, une ligne par point. */
const LUNE = Array.from({ length: 45 }, (_, i) => {
  const y = i - 22, l = Math.round(Math.sqrt(22.4 ** 2 - y * y));
  return `M${22 - l} ${i}h${2 * l + 1}v1h-${2 * l + 1}z`;
}).join("");

/** La fenêtre du logiciel : la chouette sur le champ, la jauge en briques, le fichier dans l'historique. */
function Windows() {
  const t = useT();
  return (
    <div className="dm-panneau dm-win-cadre">
      <div className="dm-win-barre"><Marque /><span className="dm-win-fen"><i /><i /><i /></span></div>
      <div className="dm-win-ciel">
        <svg className="dm-win-lune" viewBox="0 0 45 45" width={135} height={135} shapeRendering="crispEdges" focusable="false"><path d={LUNE} /></svg>
        <ChouettePixel taille={60} vivante={false} className="dm-win-chouette" />
        <span className="dm-win-champ"><Icone nom="lien" taille="s" /><span className="dm-tape">{t.mq.lienColle}</span><b>{t.mq.convertir}</b></span>
      </div>
      <span className="dm-win-ligne"><i /><span>passage.mp4<small>52 Mo</small></span><span className="dm-win-jauge" /><Ok /></span>
    </div>
  );
}

function Extension() {
  return (
    <>
      <div className="dm-fenetre">
        <div className="dm-barre"><i /><i /><i /><span className="dm-adresse">video.exemple/regarder</span></div>
        <div className="dm-video"><span className="dm-lecture" /><span className="dm-avance" /></div>
        <div className="dm-ext-outil dm-entre">
          <Marque />
          <span className="dm-formats"><b data-on="">MP4</b><b>MP3</b><b>GIF</b></span>
        </div>
        <div className="dm-frise"><span className="dm-frise-sel" /><span className="dm-tc">1:02 → 1:32</span></div>
      </div>
      <span className="dm-toast"><Ok />passage.mp4<small>4,2 Mo</small></span>
    </>
  );
}

function Premiere() {
  const t = useT();
  return (
    <>
      <div className="dm-panneau dm-pr-chutier">
        <span className="dm-titre"><Icone nom="chutier" taille="s" />{t.mq.chutier}</span>
        <span className="dm-clip"><i />plan_large.mp4</span>
        <span className="dm-clip"><i />interview.mov</span>
        <span className="dm-clip"><i />ambiance.wav</span>
        <span className="dm-clip dm-clip-nouveau"><i />passage_0102.mp4</span>
      </div>
      <div className="dm-panneau dm-pr-panneau">
        <Marque />
        <span className="dm-champ"><Icone nom="lien" taille="s" /><span className="dm-champ-texte dm-tape">{t.mq.lienColle}</span></span>
        <span className="dm-pr-ligne"><b className="dm-fmt">MP4</b><span className="dm-tc">1:02 → 1:32</span></span>
        <span className="dm-bouton">{t.mq.importer}</span>
        <span className="dm-progression"><i /></span>
      </div>
    </>
  );
}

function SmartCut() {
  const t = useT();
  return (
    <div className="dm-panneau dm-sc-cadre">
      <div className="dm-sc-tete">
        <span className="dm-titre">{t.mq.sequence}</span>
        <span className="dm-sc-compte pix">{t.mq.coupes(SC.coupes)}</span>
        <span className="dm-sc-duree"><b className="dm-sc-avant">{SC.avant}</b><b className="dm-sc-apres">{SC.apres}</b><em className="dm-sc-gain">{SC.retire}</em></span>
      </div>
      <div className="dm-sc-corps">
        <div className="dm-sc-libs"><span>V1</span><span>A1</span></div>
        <div className="dm-sc-zone">
          <div className="dm-sc-piste dm-sc-v">{SC_SEGMENTS.map((s, i) => <span key={i} className="dm-sc-seg" data-t={s.type} />)}</div>
          <div className="dm-sc-piste dm-sc-a">
            {SC_SEGMENTS.map((s, i) => (
              <span key={i} className="dm-sc-seg" data-t={s.type}>
                <svg viewBox={`0 0 ${s.largeur} ${SC.hauteur}`} preserveAspectRatio="none" focusable="false"><path d={s.traits} /></svg>
              </span>
            ))}
            <span className="dm-sc-seuil" />
          </div>
          <span className="dm-sc-fin" />
        </div>
      </div>
    </div>
  );
}

function Iphone() {
  const t = useT();
  return (
    <div className="dm-tel">
      <span className="dm-encoche" />
      <span className="dm-tel-video"><span className="dm-lecture" /></span>
      <div className="dm-feuille dm-entre">
        <span className="dm-poignee" />
        <span className="dm-apps"><i /><i className="dm-app-aethryon"><ChouettePixel taille={20} vivante={false} className="ac-chouette--avatar" /></i><i /><i /></span>
        <span className="dm-feuille-ligne"><b>AETHRYON</b><b className="dm-fmt">MP4</b></span>
      </div>
      <span className="dm-toast dm-toast--haut"><Ok />{t.mq.enregistre}</span>
      {/* La pellicule de Photos : la vidéo enregistrée arrive en dernier, cerclée d'or. */}
      <span className="dm-photos">{Array.from({ length: 11 }, (_, i) => <i key={i} />)}<i data-on=""><small>0:30</small></i></span>
    </div>
  );
}

function Discord() {
  const t = useT();
  return (
    <>
      <div className="dm-dc-salons"><i /><i /><i data-on="" /><i /></div>
      <div className="dm-dc-fil">
        <span className="dm-dc-salon"># {t.mq.salon}</span>
        <span className="dm-msg dm-msg-ancien"><i className="dm-avatar" /><span><b>sam</b><i className="dm-ligne-texte" /><i className="dm-ligne-texte dm-ligne-courte" /></span></span>
        <span className="dm-msg dm-msg-ancien"><i className="dm-avatar" /><span><b>léa</b><i className="dm-ligne-texte" /></span></span>
        <span className="dm-msg dm-entre"><i className="dm-avatar" /><span><b>{t.mq.toi}</b><code>/convert lien MP4</code></span></span>
        <span className="dm-msg dm-msg-bot">
          <i className="dm-avatar dm-avatar-or"><ChouettePixel taille={20} vivante={false} className="ac-chouette--avatar" /></i>
          <span><b>AETHRYON</b><span className="dm-ecrit"><i /><i /><i /></span><span className="dm-fichier"><Icone nom="fichier" taille="s" />passage.mp4<small>12 Mo</small></span></span>
        </span>
      </div>
    </>
  );
}

/** Forme d'onde de la démonstration Tools : 61 traits calculés une fois (déterministe, identique au pré-rendu). */
const ONDE = Array.from({ length: 61 }, (_, i) => {
  const x = (i / 60) * 200, h = 3 + Math.abs(Math.sin(i * 0.45) * 8 + Math.sin(i * 1.7) * 4);
  return `M${x.toFixed(1)} ${(15 - h).toFixed(1)}V${(15 + h).toFixed(1)}`;
}).join("");

function Tools() {
  const t = useT();
  return (
    <>
      <div className="dm-panneau dm-tl-cadre">
        <div className="dm-tl-apercu"><span className="dm-lecture" /></div>
        <div className="dm-tl-piste">
          <svg className="dm-onde" viewBox="0 0 200 30" preserveAspectRatio="none" focusable="false"><path d={ONDE} /></svg>
          <span className="dm-tl-region"><i /><i /></span>
        </div>
        <div className="dm-tl-pied">
          <span className="dm-tc">0:42 → 1:12</span>
          <span className="dm-bouton dm-tl-export"><span>{t.mq.exporter} MP4</span><span><Ok />passage.mp4<small>6,1 Mo</small></span></span>
        </div>
      </div>
    </>
  );
}

const DEMOS: Record<DemoId, () => ReactNode> = { desktop: Windows, extension: Extension, premiere: Premiere, smartcut: SmartCut, iphone: Iphone, discord: Discord, tools: Tools };

/** Une démonstration dans son état : étape 0, 1 ou 2 ; `anime` : les entrées de l'étape 1 se jouent (pas au pré-rendu). */
export function Demo({ id, etape, anime }: { id: DemoId; etape: number; anime: boolean }) {
  const Contenu = DEMOS[id];
  return (
    <div className={`dm dm-${id === "desktop" ? "win" : id === "smartcut" ? "sc" : id === "extension" ? "ext" : id === "premiere" ? "pr" : id === "iphone" ? "ios" : id === "discord" ? "dc" : "tl"}`}
      data-demo={id} data-e1={etape >= 1 ? "" : undefined} data-e2={etape >= 2 ? "" : undefined} data-anime={anime ? "" : undefined} aria-hidden="true">
      <Contenu />
    </div>
  );
}
