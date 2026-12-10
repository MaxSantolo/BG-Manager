/**
 * Il marchio fuori dal CSS: favicon, icona iOS, manifest, theme-color e
 * immagine del report sono generati lato server e non leggono i token.
 * Questi valori SONO i token del tema scuro di app/globals.css (il marchio è
 * navy), e scripts/check-contrast.mjs fallisce se divergono.
 */
export const BRAND = {
  navy: "#111a2e",       // = --bg-card scuro: barra, theme-color, fondo dell'icona
  deep: "#0a1020",       // = --bg-base scuro: splash del manifest
  tile: "#19253d",       // = --bg-elevated scuro: la faccia del dado
  azure: "#38b6ff",      // = --accent scuro: puntini e accento su fondo navy
  azureDeep: "#0a6fb8",  // = --accent chiaro: riempimento con testo bianco
} as const;

/**
 * Il dado, unico disegno del marchio (favicon, icona iOS, login). I colori sono
 * parametri: valori fissi per le icone, var(--…) dove deve seguire il tema.
 * plate: fondo quadrato dietro al dado; radius 0 per iOS, che arrotonda da sé.
 */
export function diceMarkSvg(c: { tile: string; pip: string; plate?: string; plateRadius?: number }): string {
  const plate = c.plate ? `<rect width="100" height="100" rx="${c.plateRadius ?? 22}" fill="${c.plate}"/>` : "";
  const pips = [[35, 35], [65, 35], [35, 65], [65, 65]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${c.pip}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${plate}`
    + `<rect x="12" y="12" width="76" height="76" rx="14" fill="${c.tile}" stroke="${c.pip}" stroke-width="4"/>`
    + `${pips}</svg>`;
}
