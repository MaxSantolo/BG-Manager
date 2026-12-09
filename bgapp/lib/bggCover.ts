/**
 * BGG gives a cover in two sizes, and nothing in between:
 * - `thumbnail` fits 200×150, so its larger side is 150–200px: ~9 KB (median);
 * - `image` is the original scan: ~825 KB median, p90 2.7 MB, up to ~4 MB.
 * (Measured on the collection 2026-12-10; every game with a cover has both.)
 */
export const BGG_THUMB_MIN_SIDE = 150;

export interface CoverFields {
  thumbnail?: string | null;
  image?: string | null;
}

/**
 * The cover to draw on screen. In a preview (a card, a row, a picker's result)
 * it is the thumbnail: no box there is larger than 96 css px, and the original
 * costs ~90× the bytes for a picture that small. The original is drawn only
 * where the cover is the subject of the page (the game's own page). The report
 * image sizes covers server-side instead (lib/reportCovers).
 */
export function screenCover(c: CoverFields, use: "preview" | "subject" = "preview"): string | null {
  return (use === "subject" ? c.image || c.thumbnail : c.thumbnail || c.image) || null;
}
