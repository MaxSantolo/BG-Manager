/**
 * BGG gives a cover in two sizes, and nothing in between:
 * - `thumbnail` fits 200×150, so its larger side is 150–200px: ~9 KB (median);
 * - `image` is the original scan: ~825 KB median, p90 2.7 MB, up to ~4 MB.
 * (Measured on the collection 2026-12-10; every game with a cover has both.)
 * BGG does have sizes in between, but each carries its own signature in the
 * URL, which the stored URLs can't give: those are made here (/api/cover).
 */
export const BGG_THUMB_MIN_SIDE = 150;

export interface CoverFields {
  thumbnail?: string | null;
  image?: string | null;
}

/**
 * The sizes a cover is resized to, in px of the side that fits the box: one
 * set for the screen (/api/cover) and the report image (lib/reportCovers), so
 * that every cover has a handful of cached variants, not one per layout.
 */
export const COVER_SIZES = [64, 128, 240, 360, 540, 720, 1080] as const;
export type CoverSize = (typeof COVER_SIZES)[number];

export const coverSizeFor = (px: number): CoverSize =>
  COVER_SIZES.find((s) => s >= px) ?? COVER_SIZES[COVER_SIZES.length - 1];

export const isCoverSize = (n: number): n is CoverSize => (COVER_SIZES as readonly number[]).includes(n);

/**
 * How the box draws the cover, as CSS object-fit does: whole inside it
 * (the larger side fits), or filling it (the smaller side fits, the rest is cut).
 */
export type CoverFit = "contain" | "cover";

/** BGG's image host: the only source /api/cover resizes from. */
export const BGG_IMAGES = "https://cf.geekdo-images.com";

/** The path of a cover on BGG's image host; null for any other URL. */
export function bggImagePath(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.startsWith("//") ? `https:${url}` : url);
    return u.hostname === new URL(BGG_IMAGES).hostname ? u.pathname : null;
  } catch {
    return null;
  }
}

/**
 * The picture a BGG cover URL shows (its `pic…` id): the same picture has
 * many URLs, one per size and format, so this is what two covers are
 * compared by. null for a URL that isn't a BGG picture.
 */
export function bggPictureId(url: string | null | undefined): string | null {
  return url?.match(/\/pic(\d+)\.\w+$/)?.[1] ?? null;
}

export const sizedCoverUrl = (path: string, size: CoverSize, fit: CoverFit) =>
  `/api/cover?p=${encodeURIComponent(path)}&w=${size}${fit === "cover" ? "&fit=cover" : ""}`;

export const hasCover = (c: CoverFields) => !!(c.thumbnail || c.image);

/** Today's phones go to 3×; past that nobody sees a difference. */
const MAX_DENSITY = 3;

export interface CoverImg { src: string; srcSet?: string; sizes?: string }

/**
 * What to load for a cover drawn on screen in a box of `px` css pixels (for
 * a fluid box: the largest it gets, with `sizes` giving the browser the real
 * one). The one decision of the app, so that a box can grow without its
 * cover going soft, and shrink without loading megabytes.
 * - When the BGG thumbnail is sharp at every density (contained, px·3 ≤ 150)
 *   it is the whole answer: rows and lists cost what they always did.
 * - Otherwise the browser picks from a srcset: the thumbnail (when
 *   contained, as 150w: its larger side is at least that; filling a box its
 *   smaller side counts, and that one is unknown) and the original resized
 *   by /api/cover, up to px·3. Never the original itself.
 * A cover from anywhere else than BGG's host is drawn as it is.
 */
export function coverImage(c: CoverFields, px: number, fit: CoverFit = "contain", sizes?: string): CoverImg | null {
  const thumb = c.thumbnail || null;
  const path = bggImagePath(c.image);
  const thumbFits = !!thumb && fit === "contain";
  if (thumb && (!path || (thumbFits && px * MAX_DENSITY <= BGG_THUMB_MIN_SIDE))) return { src: thumb };
  if (!path) return c.image ? { src: c.image } : null;

  const top = coverSizeFor(px * MAX_DENSITY);
  const set = COVER_SIZES
    .filter((s) => s <= top && !(thumbFits && s <= BGG_THUMB_MIN_SIDE))
    .map((s) => `${sizedCoverUrl(path, s, fit)} ${s}w`);
  if (thumbFits) set.unshift(`${thumb} ${BGG_THUMB_MIN_SIDE}w`);
  return {
    src: thumb ?? sizedCoverUrl(path, coverSizeFor(px), fit),
    srcSet: set.join(", "),
    sizes: sizes ?? `${px}px`,
  };
}
