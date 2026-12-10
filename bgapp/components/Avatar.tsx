import RemoteImage from "@/components/RemoteImage";

/**
 * L'avatar di un giocatore, ovunque (modali delle partite, prestiti, rubrica,
 * rivali): foto BGG se c'è, altrimenti le iniziali su una tinta che dipende
 * solo dal nome. Prima erano due: sei colori fissi da una parte e una tinta
 * per nome in Rivali, così la stessa persona aveva due colori.
 *
 * La tinta è fissa in ogni tema, come il testo sopra: fondo hsl(h 42% 30%),
 * testo hsl(h 70% 88%) danno almeno 4,89:1 su tutte le 360 tinte.
 */
export function playerHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function initials(name: string): string {
  const w = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? "?").slice(0, 1)).toUpperCase();
}

export default function Avatar({ name, url, size = 26 }: { name: string; url?: string | null; size?: number }) {
  if (url) {
    return (
      <RemoteImage src={url} alt="" width={size} height={size}
        className="rounded-full object-cover flex-shrink-0"
        style={{ width: size, height: size }} />
    );
  }
  const h = playerHue(name || "?");
  return (
    <span className="inline-flex items-center justify-center rounded-full font-semibold flex-shrink-0 select-none"
      style={{
        width: size, height: size, fontSize: size * 0.4,
        backgroundColor: `hsl(${h} 42% 30%)`, color: `hsl(${h} 70% 88%)`,
        boxShadow: `inset 0 0 0 1px hsl(${h} 45% 45% / 0.6)`,
      }} aria-hidden>
      {initials(name || "?")}
    </span>
  );
}
