// Les liens collés : on en accepte plusieurs d'un coup (un par ligne, ou séparés par des espaces). Le nom de la plateforme
// sert seulement à l'affichage : ce PC accepte n'importe quelle page publique, le moteur dit s'il sait la lire.
const NOMS: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/, "YouTube"], [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)(instagram\.com|instagr\.am)$/, "Instagram"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "X"], [/(^|\.)(facebook\.com|fb\.watch)$/, "Facebook"], [/(^|\.)twitch\.tv$/, "Twitch"], [/(^|\.)(vimeo\.com)$/, "Vimeo"],
  [/(^|\.)(dailymotion\.com|dai\.ly)$/, "Dailymotion"], [/(^|\.)soundcloud\.com$/, "SoundCloud"], [/(^|\.)(reddit\.com|redd\.it)$/, "Reddit"], [/(^|\.)bsky\.app$/, "Bluesky"],
  [/(^|\.)(wikimedia\.org|wikipedia\.org)$/, "Wikimedia Commons"], [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, "Pinterest"], [/(^|\.)archive\.org$/, "Internet Archive"], [/(^|\.)snapchat\.com$/, "Snapchat"],
];
const CODES: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", x: "X", twitter: "X", bluesky: "Bluesky", wikimedia: "Wikimedia Commons", local: "Ce PC" };

export function hote(url: string): string | null {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.hostname.toLowerCase().replace(/^(www|m)\./, "") : null;
  } catch { return null; }
}

/** « YouTube », sinon le nom du site (« exemple.fr »). */
export function nomDuSite(url: string): string | null {
  const h = hote(url);
  return h && (NOMS.find(([r]) => r.test(h))?.[1] ?? h);
}

/** Nom affiché d'une plateforme reçue du cœur (« youtube » → « YouTube »). */
export const nomPlateforme = (p: string | null | undefined): string | null => (p ? CODES[p.toLowerCase()] ?? p : null);

/** Liens d'un texte collé, sans doublon ; une adresse sans « https:// » est complétée. */
export function liensDe(texte: string): string[] {
  const vus = new Set<string>();
  for (const mot of texte.split(/\s+/)) {
    const brut = mot.replace(/^[<("'«]+|[>)"'»,;]+$/g, "");
    const url = /^https?:\/\//i.test(brut) ? brut : /^[\w-]+(\.[\w-]+)+\/\S+$/.test(brut) ? `https://${brut}` : null;
    if (url && hote(url)) vus.add(url);
  }
  return [...vus];
}
