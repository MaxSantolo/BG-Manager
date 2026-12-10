/**
 * Renders the play report as a PNG: one renderer for the download and for the
 * on-screen preview, so what you see is what you get.
 *
 * Satori lays it out as SVG; resvg rasterizes it. Not next/og's ImageResponse:
 * that picks its rasterizer by itself, librsvg via sharp whenever sharp can be
 * imported (here it can, it sizes the covers), and librsvg is pathologically
 * slow on the masks Satori puts on every image and every overflow:hidden
 * child: 5.5–7s per image measured, against 0.1–0.35s for resvg on the same SVG.
 * The font is the app's own (Geist, OFL, in assets/fonts), passed explicitly.
 * Layout maths lives in lib/reportLayout. Order of work: geometry first, so
 * each cover's drawn size is known; then the covers at that size
 * (lib/reportCovers); then the drawing.
 *
 * Satori draws plain <img> only, so the no-img-element rule is off here.
 */
/* eslint-disable @next/next/no-img-element */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori, { type Font } from "satori";
import { Resvg } from "@resvg/resvg-js";
import type { ReactElement } from "react";
import type { PlayReport, ReportGame } from "@/lib/playReport";
import { coverFor } from "@/lib/reportCovers";
import { BRAND } from "@/lib/brand";
import {
  FORMATS, PAD, GAP, LIST_GAP, TITLE_PX,
  headerHeight, fitMasonry, fitGrid, fitList, formatMinutes, type ReportOptions,
} from "@/lib/reportLayout";

// Read once per process (Next traces files joined to process.cwd()).
let fontsLoad: Promise<Font[]> | undefined;
const fonts = () =>
  (fontsLoad ??= Promise.all(
    (["Regular", "Bold"] as const).map(w => readFile(join(process.cwd(), `assets/fonts/Geist-${w}.ttf`))),
  ).then(([regular, bold]) => [
    { name: "Geist", data: regular, weight: 400, style: "normal" },
    { name: "Geist", data: bold, weight: 700, style: "normal" },
  ]));

// Fondo, faccia e accento vengono dal marchio (navy + azzurro); il badge delle
// partite è l'azzurro pieno con testo bianco (5,3:1), NUOVO resta verde.
const C = {
  bg: BRAND.navy, tile: BRAND.tile, text: "#eef3fb", muted: "#9aacbf", faint: "#5c7080",
  accent: BRAND.azure, badge: BRAND.azureDeep, fresh: "#2f7d5b", track: "#1d2a40",
};

/** Cover source per game key, already at the size it is drawn. */
type Srcs = Map<string, string | null>;

/** A cover contained (never cropped) in a box×box square. */
const contain = (ratio: number, box: number) => {
  const r = ratio || 1;
  return { w: Math.round(r >= 1 ? box : box * r), h: Math.round(r >= 1 ? box / r : box) };
};

function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function Placeholder({ name, w, h }: { name: string; w: number; h: number }) {
  return (
    <div style={{
      display: "flex", width: w, height: h, alignItems: "center", justifyContent: "center",
      borderRadius: 6, backgroundColor: C.tile, color: C.faint, padding: 6, textAlign: "center",
      fontSize: Math.max(10, Math.floor(Math.min(w, h) / 9)),
    }}>
      {name.slice(0, 24)}
    </div>
  );
}

/**
 * What sits over a cover: the "new" tag (top left) and the badge with play
 * count and time (bottom right), sized to the tile; nothing on tiles too small
 * to read. Each is its own single-element component, never a fragment: Satori
 * lays a fragment's children out as one block in the flow, so their
 * absolute insets land beside the cover instead of on it.
 */
const overlayFont = (tileW: number) => Math.max(10, Math.min(16, Math.floor(tileW / 9)));

function NewTag({ g, tileW, o }: { g: ReportGame; tileW: number; o: ReportOptions }) {
  if (tileW < 40 || !o.news || !g.isNew) return null;
  return (
    <div style={{
      position: "absolute", left: 0, top: 0, display: "flex", padding: "2px 6px",
      borderTopLeftRadius: 6, borderBottomRightRadius: 8, backgroundColor: C.fresh,
      color: C.text, fontSize: overlayFont(tileW) - 2, fontWeight: 700, letterSpacing: 1,
    }}>NUOVO</div>
  );
}

function PlaysBadge({ g, tileW, o }: { g: ReportGame; tileW: number; o: ReportOptions }) {
  if (tileW < 40) return null;
  const parts: string[] = [];
  if (o.badges && g.plays > 1) parts.push(String(g.plays));
  if (o.hours && g.minutes > 0 && tileW >= 150) parts.push(formatMinutes(g.minutes));
  if (!parts.length) return null;
  const font = overlayFont(tileW);
  return (
    <div style={{
      position: "absolute", right: 0, bottom: 0, display: "flex", alignItems: "center",
      height: font + 10, padding: "0 6px", borderTopLeftRadius: 8, borderBottomRightRadius: 6,
      backgroundColor: C.badge, color: C.text, fontSize: font, fontWeight: 700,
    }}>{parts.join(" · ")}</div>
  );
}

type MasonryFit = ReturnType<typeof fitMasonry<ReportGame>>;

function Collage({ fit: { columns, colWidth }, availW, srcs, o }: { fit: MasonryFit; availW: number; srcs: Srcs; o: ReportOptions }) {
  return (
    <div style={{ display: "flex", gap: GAP, justifyContent: "center", width: availW }}>
      {columns.map((col, ci) => (
        <div key={ci} style={{ display: "flex", flexDirection: "column", gap: GAP, width: colWidth }}>
          {col.map(g => {
            const h = Math.round(colWidth / (g.ratio || 1));
            const src = srcs.get(g.key);
            return (
              // The placeholder takes the cover's own box: the columns were packed with it.
              <div key={g.key} style={{ display: "flex", position: "relative", width: colWidth, height: h }}>
                {src
                  ? <img src={src} width={colWidth} height={h} style={{ borderRadius: 6 }} alt="" />
                  : <Placeholder name={g.name} w={colWidth} h={h} />}
                <NewTag g={g} tileW={colWidth} o={o} />
                <PlaysBadge g={g} tileW={colWidth} o={o} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Grid({ games, fit: { cols, tile }, availW, srcs, o }: { games: ReportGame[]; fit: ReturnType<typeof fitGrid>; availW: number; srcs: Srcs; o: ReportOptions }) {
  const rows = Array.from({ length: Math.ceil(games.length / cols) }, (_, r) => games.slice(r * cols, r * cols + cols));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: GAP, alignItems: "center", width: availW }}>
      {rows.map((row, ri) => (
        <div key={ri} style={{ display: "flex", gap: GAP, width: cols * tile + (cols - 1) * GAP }}>
          {row.map(g => {
            const { w, h } = contain(g.ratio, tile);
            const src = srcs.get(g.key);
            return (
              <div key={g.key} style={{
                display: "flex", position: "relative", width: tile, height: tile, borderRadius: 6,
                backgroundColor: C.tile, alignItems: "center", justifyContent: "center",
              }}>
                {src
                  ? <img src={src} width={w} height={h} style={{ borderRadius: 4 }} alt="" />
                  : <Placeholder name={g.name} w={tile} h={tile} />}
                <NewTag g={g} tileW={tile} o={o} />
                <PlaysBadge g={g} tileW={tile} o={o} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const listCover = (rowH: number) => rowH - 6;

function List({ games, fit: { rowH, shown, overflow }, availW, srcs, o }: { games: ReportGame[]; fit: ReturnType<typeof fitList>; availW: number; srcs: Srcs; o: ReportOptions }) {
  const max = Math.max(...games.map(g => g.plays));
  const font = Math.max(13, Math.min(32, Math.round(rowH * 0.34)));
  const small = Math.round(font * 0.75);
  const cover = listCover(rowH);
  const rankW = Math.round(font * 1.9);
  const rightW = Math.round(font * 4.6);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: LIST_GAP, width: availW }}>
      {games.slice(0, shown).map((g, i) => {
        const { w, h } = contain(g.ratio, cover);
        const src = srcs.get(g.key);
        return (
          <div key={g.key} style={{ display: "flex", alignItems: "center", gap: 14, height: rowH }}>
            <div style={{ display: "flex", width: rankW, justifyContent: "flex-end", color: C.muted, fontSize: font, fontWeight: 700 }}>
              {i + 1}
            </div>
            <div style={{ display: "flex", width: cover, height: cover, alignItems: "center", justifyContent: "center" }}>
              {src
                ? <img src={src} width={w} height={h} style={{ borderRadius: 4 }} alt="" />
                : <Placeholder name={g.name} w={cover} h={cover} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: Math.max(3, Math.round(rowH * 0.08)), overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  display: "flex", color: C.text, fontSize: font, overflow: "hidden",
                  whiteSpace: "nowrap", textOverflow: "ellipsis", maxWidth: availW - rankW - cover - rightW - 120,
                }}>{g.name}</div>
                {o.news && g.isNew && (
                  <div style={{
                    display: "flex", padding: "1px 6px", borderRadius: 4, backgroundColor: C.fresh,
                    color: C.text, fontSize: Math.max(10, small - 2), fontWeight: 700, letterSpacing: 1,
                  }}>NUOVO</div>
                )}
              </div>
              <div style={{ display: "flex", height: Math.max(4, Math.round(rowH * 0.1)), backgroundColor: C.track, borderRadius: 3 }}>
                <div style={{ display: "flex", width: `${Math.max(2, (g.plays / max) * 100)}%`, backgroundColor: C.accent, borderRadius: 3 }} />
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", width: rightW, alignItems: "flex-end" }}>
              <div style={{ display: "flex", color: C.text, fontSize: font, fontWeight: 700 }}>
                {g.plays}×
              </div>
              {o.hours && g.minutes > 0 && rowH >= 44 && (
                <div style={{ display: "flex", color: C.muted, fontSize: small }}>{formatMinutes(g.minutes)}</div>
              )}
            </div>
          </div>
        );
      })}
      {overflow > 0 && (
        <div style={{ display: "flex", height: 40, alignItems: "flex-end", color: C.muted, fontSize: 20 }}>
          + altri {overflow} {overflow === 1 ? "gioco" : "giochi"}
        </div>
      )}
    </div>
  );
}

/** A laid-out body: its height, every drawn cover with its larger side in px, and how to draw it. */
interface Plan {
  height: number;
  covers: [ReportGame, number][];
  draw: (srcs: Srcs) => ReactElement;
}

function plan(games: ReportGame[], availW: number, availH: number | null, o: ReportOptions): Plan {
  if (o.layout === "list") {
    const fit = fitList(games.length, availH);
    const box = listCover(fit.rowH);
    return {
      height: fit.height,
      covers: games.slice(0, fit.shown).map(g => [g, box]),
      draw: srcs => <List games={games} fit={fit} availW={availW} srcs={srcs} o={o} />,
    };
  }
  if (o.layout === "grid") {
    const fit = fitGrid(games.length, availW, availH);
    return {
      height: fit.height,
      covers: games.map(g => [g, fit.tile]),
      draw: srcs => <Grid games={games} fit={fit} availW={availW} srcs={srcs} o={o} />,
    };
  }
  const fit = fitMasonry(games, availW, availH);
  return {
    height: fit.height,
    covers: games.map(g => [g, Math.max(fit.colWidth, fit.colWidth / (g.ratio || 1))]),
    draw: srcs => <Collage fit={fit} availW={availW} srcs={srcs} o={o} />,
  };
}

/** A few at a time: each large cover is a multi-MB download plus a decode. */
const COVER_CONCURRENCY = 6;

async function resolveCovers(covers: [ReportGame, number][]): Promise<Srcs> {
  const srcs: Srcs = new Map();
  const queue = [...covers];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [g, px] = next;
      srcs.set(g.key, await coverFor(g, Math.ceil(px)));
    }
  };
  await Promise.all(Array.from({ length: Math.min(COVER_CONCURRENCY, queue.length) }, worker));
  return srcs;
}

export async function renderReportImage(report: PlayReport, o: ReportOptions): Promise<Response> {
  const { width, height: fixedH } = FORMATS[o.format];
  const games = o.limit ? report.games.slice(0, o.limit) : report.games;
  const headerH = headerHeight(o.title, width);
  const availW = width - PAD * 2;
  const availH = fixedH == null ? null : fixedH - PAD * 2 - headerH;

  const body = plan(games, availW, availH, o);
  const srcs = await resolveCovers(body.covers);
  const height = fixedH ?? Math.ceil(PAD * 2 + headerH + body.height);

  const hours = Math.round(report.totalMinutes / 60);
  const stats = [
    `${report.totalPlays} partite`, `${report.totalGames} giochi`,
    ...(hours > 0 ? [`${hours} ore`] : []),
    ...(o.news && report.totalNew > 0 ? [`${report.totalNew} ${report.totalNew === 1 ? "nuovo" : "nuovi"}`] : []),
  ].join(" · ");
  const limited = games.length < report.games.length ? ` · i ${games.length} più giocati` : "";

  const svg = await satori(
    (
      <div style={{
        width, height, display: "flex", flexDirection: "column", padding: PAD,
        backgroundColor: C.bg, fontFamily: "Geist",
      }}>
        <div style={{ display: "flex", flexDirection: "column", marginBottom: 28 }}>
          <div style={{ display: "flex", fontSize: TITLE_PX, lineHeight: 1.15, fontWeight: 700, color: C.text }}>{o.title}</div>
          <div style={{ display: "flex", fontSize: 24, lineHeight: 1.25, color: C.muted, marginTop: 8 }}>
            {`${formatDay(o.from)} — ${formatDay(o.to)}${limited}`}
          </div>
          <div style={{ display: "flex", fontSize: 22, lineHeight: 1.25, color: C.accent, marginTop: 10 }}>{stats}</div>
        </div>
        <div style={{
          display: "flex", flex: 1,
          // Fixed formats: covers centred in the space left; the list reads from the top.
          alignItems: availH != null && o.layout !== "list" ? "center" : "flex-start",
        }}>
          {body.draw(srcs)}
        </div>
      </div>
    ),
    { width, height, fonts: await fonts() },
  );
  // Satori draws text as paths: resvg needs no fonts (loading the system's costs ~2.5s).
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } })
    .render()
    .asPng();
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      // Short private cache: the preview and the download are the same URL, so
      // downloading what's on screen doesn't render it twice.
      "Cache-Control": "private, max-age=600",
    },
  });
}
