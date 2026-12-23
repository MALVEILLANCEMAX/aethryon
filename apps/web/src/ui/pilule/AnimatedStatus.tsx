// Remplacement fluide d'une ligne de texte de la capsule. Comme dans la référence, l'ancien texte ne cède pas sa place
// d'un coup : il reste où il était, monte un peu en s'effaçant, pendant que le nouveau arrive d'un peu plus bas, au
// même endroit. Les deux sont EMPILÉS dans la même case d'une grille CSS (pas le mode « popLayout » de Motion, qui
// injecte une balise <style> que la politique de sécurité du site refuse : style-src 'self'). La forme qui se resserre
// les coupe au passage (overflow de la capsule) : le texte ne déborde jamais visuellement de la matière.
//
// Le flou n'existe que PENDANT le passage (1,5 px au plus) : au repos, aucun filtre sur les glyphes, qui restent nets.
// Des changements très rapprochés ne font pas de file d'attente : chaque nouveau texte remplace le précédent ; les
// sortants finissent leur fondu de 140 ms chacun de leur côté.
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { TEXTE } from "./motion.ts";

export function AnimatedStatus({ cle, children, calme, className }: {
  /** Ce qui identifie le contenu : une même clé ne rejoue rien. */
  cle: string;
  children: ReactNode;
  calme: boolean;
  className?: string;
}) {
  const entree = calme ? { opacity: 0 } : { opacity: 0, y: TEXTE.monte, filter: `blur(${TEXTE.flou}px)` };
  const sortie = calme ? { opacity: 0, transition: { duration: 0.08 } }
    : { opacity: 0, y: TEXTE.descend, filter: `blur(${TEXTE.flou}px)`, transition: { duration: TEXTE.sortie, ease: [0.4, 0, 1, 1] as const } };
  return (
    <span className={["cp-texte", className].filter(Boolean).join(" ")}>
      <AnimatePresence initial={false}>
        <Ligne
          key={cle}
          className="cp-texte-ligne"
          initial={entree}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
          exit={sortie}
          transition={{ duration: calme ? 0.08 : TEXTE.entree, ease: [0.22, 0.8, 0.26, 1] }}
        >
          {children}
        </Ligne>
      </AnimatePresence>
    </span>
  );
}

/** La ligne qui s'en va reste visible le temps de son fondu, mais les lecteurs d'écran ne la lisent plus : le nom du
 *  bouton de la capsule n'est jamais l'ancien et le nouveau texte collés. */
const Ligne = forwardRef<HTMLSpanElement, ComponentProps<typeof motion.span>>(function Ligne(props, ref) {
  const present = useIsPresent();
  // En partant, elle n'est plus bornée par la largeur visée (qui a déjà changé) : la forme la coupe, sans « … ».
  return <motion.span ref={ref} {...props} style={present ? props.style : { ...props.style, maxWidth: "none" }} aria-hidden={present ? undefined : true} />;
});
