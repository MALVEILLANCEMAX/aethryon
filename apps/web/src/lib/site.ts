/** Adresse publique du site, fixée à la construction (SITE_URL du Dockerfile → VITE_SITE_URL) : https://aethryon.fr en
 *  production, https://raccourci.malvu.fr en développement (docs/ENVIRONNEMENTS.md). Sans barre finale. Les essais hors
 *  Docker prennent l'adresse de production. */
export const SITE_URL: string = ((import.meta.env.VITE_SITE_URL as string | undefined) || "https://aethryon.fr").replace(/\/+$/, "");
/** Nom d'hôte cité dans les textes, par exemple « aethryon.fr ». */
export const SITE_HOTE: string = new URL(SITE_URL).host;
