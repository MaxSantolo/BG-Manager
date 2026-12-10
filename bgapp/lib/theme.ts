/**
 * Tema dell'interfaccia. La scelta vive in un cookie, non in localStorage: il
 * server la legge e scrive <html data-theme> già nel primo HTML, quindi niente
 * script prima del paint, niente lampo del tema sbagliato e niente mismatch di
 * idratazione da zittire. "system" segue il sistema operativo via CSS
 * (color-scheme: light dark), senza JavaScript.
 */
export const THEMES = ["dark", "light", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "bgm-theme";
/** Senza cookie: il navy scuro di sempre. */
export const DEFAULT_THEME: Theme = "dark";

export function parseTheme(v: string | undefined | null): Theme {
  return (THEMES as readonly string[]).includes(v ?? "") ? (v as Theme) : DEFAULT_THEME;
}
