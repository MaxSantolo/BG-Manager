/**
 * The report image: its options and its geometry, as pure functions.
 *
 * Options travel as URL parameters from ReportTool to /api/report/image; both
 * sides use reportQuery / parseReportOptions, so the names can't drift. The
 * geometry is computed here, not guessed in the renderer: in a fixed format
 * (square, story) the tile size is what makes every game fit.
 */
import { columnsFor, packColumns, columnHeights, type Sized } from "@/lib/collageLayout";

export const LAYOUTS = ["collage", "grid", "list"] as const;
export type ReportLayout = (typeof LAYOUTS)[number];

export const FORMATS = {
  wide:   { width: 1200, height: null },
  square: { width: 1080, height: 1080 },
  story:  { width: 1080, height: 1920 },
} as const satisfies Record<string, { width: number; height: number | null }>;
export type ReportFormat = keyof typeof FORMATS;

/** How many games to draw, most played first; 0 = all of them. */
export const LIMITS = [0, 10, 25, 50] as const;

export interface ReportOptions {
  from: string;
  to: string;
  title: string;
  layout: ReportLayout;
  format: ReportFormat;
  limit: number;
  /** Play count on covers played more than once. */
  badges: boolean;
  /** Play time per game. */
  hours: boolean;
  /** Mark the games played for the first time ever. */
  news: boolean;
}

export const DEFAULT_TITLE = "Partite giocate";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function reportQuery(o: ReportOptions): string {
  const q = new URLSearchParams({
    from: o.from, to: o.to, title: o.title, layout: o.layout, format: o.format, limit: String(o.limit),
  });
  if (o.badges) q.set("badges", "1");
  if (o.hours) q.set("hours", "1");
  if (o.news) q.set("news", "1");
  return q.toString();
}

export function parseReportOptions(sp: URLSearchParams): ReportOptions | { error: string } {
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to)) return { error: "Servono from e to (AAAA-MM-GG)" };
  const layout = sp.get("layout") ?? "collage";
  const format = sp.get("format") ?? "wide";
  const limit = Number(sp.get("limit") ?? 0);
  if (!(LAYOUTS as readonly string[]).includes(layout)) return { error: `Impaginazione sconosciuta: ${layout}` };
  if (!(format in FORMATS)) return { error: `Formato sconosciuto: ${format}` };
  if (!(LIMITS as readonly number[]).includes(limit)) return { error: `Limite non previsto: ${sp.get("limit")}` };
  return {
    from, to,
    title: sp.get("title")?.trim().slice(0, 60) || DEFAULT_TITLE,
    layout: layout as ReportLayout,
    format: format as ReportFormat,
    limit,
    badges: sp.get("badges") === "1",
    hours: sp.get("hours") === "1",
    news: sp.get("news") === "1",
  };
}

// ── Geometry ──────────────────────────────────────────────────────────────────

export const PAD = 40;
export const GAP = 10;
export const TITLE_PX = 46;

/**
 * Header height from its real line metrics, not a fixed guess: a fixed 140px
 * once cut the bottom of the collage (the header is ~157px, and a long title
 * wraps). ~0.61em per character is a safe average for the title font.
 */
export function headerHeight(title: string, width: number): number {
  const perLine = Math.floor((width - PAD * 2) / (TITLE_PX * 0.61));
  const lines = Math.min(3, Math.max(1, Math.ceil(title.length / perLine)));
  return Math.ceil(lines * TITLE_PX * 1.15) + 8 + Math.ceil(24 * 1.25) + 10 + Math.ceil(22 * 1.25) + 28;
}

/** Masonry: every cover at its own proportions. Fixed height: the fewest columns (largest tiles) that fit. */
export function fitMasonry<T extends Sized>(items: T[], availW: number, availH: number | null) {
  const place = (cols: number) => {
    const colWidth = Math.max(1, Math.floor((availW - GAP * (cols - 1)) / cols));
    const columns = packColumns(items, cols, colWidth);
    return { cols, colWidth, columns, height: Math.ceil(Math.max(...columnHeights(columns, colWidth, GAP))) };
  };
  if (availH == null) return place(columnsFor(items.length));
  let fit = place(items.length);
  for (let cols = 1; cols < items.length; cols++) {
    const p = place(cols);
    if (p.height <= availH) { fit = p; break; }
  }
  return fit;
}

/** Uniform grid of square tiles. Fixed height: the column count that gives the largest tile. */
export function fitGrid(n: number, availW: number, availH: number | null) {
  const size = (cols: number) => {
    const rows = Math.ceil(n / cols);
    const byW = (availW - GAP * (cols - 1)) / cols;
    const byH = availH == null ? Infinity : (availH - GAP * (rows - 1)) / rows;
    return { cols, rows, tile: Math.max(1, Math.floor(Math.min(byW, byH))) };
  };
  let best = size(availH == null ? columnsFor(n) : 1);
  if (availH != null) for (let c = 2; c <= n; c++) { const s = size(c); if (s.tile > best.tile) best = s; }
  return { ...best, height: best.rows * best.tile + (best.rows - 1) * GAP };
}

export const LIST_GAP = 6;
const ROW_WIDE = 64, ROW_MIN = 34, ROW_MAX = 110, FOOTER = 40, WIDE_MAX_ROWS = 100;

/**
 * Ranked rows. Fixed height: rows grow to fill it (up to ROW_MAX); when even
 * ROW_MIN can't hold them all, the rest is summed up in a footer line.
 */
export function fitList(n: number, availH: number | null) {
  const height = (rowH: number, shown: number, overflow: number) =>
    shown * rowH + Math.max(0, shown - 1) * LIST_GAP + (overflow ? FOOTER : 0);
  if (availH == null) {
    const shown = Math.min(n, WIDE_MAX_ROWS);
    return { rowH: ROW_WIDE, shown, overflow: n - shown, height: height(ROW_WIDE, shown, n - shown) };
  }
  const ideal = Math.floor((availH - LIST_GAP * (n - 1)) / n);
  if (ideal >= ROW_MIN) {
    const rowH = Math.min(ROW_MAX, ideal);
    return { rowH, shown: n, overflow: 0, height: height(rowH, n, 0) };
  }
  const shown = Math.max(1, Math.floor((availH - FOOTER + LIST_GAP) / (ROW_MIN + LIST_GAP)));
  return { rowH: ROW_MIN, shown, overflow: n - shown, height: height(ROW_MIN, shown, n - shown) };
}

/** "45 min", "2,5 h", "12 h". */
export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = min / 60;
  return h < 10 ? `${h.toFixed(1).replace(".", ",").replace(",0", "")} h` : `${Math.round(h)} h`;
}
