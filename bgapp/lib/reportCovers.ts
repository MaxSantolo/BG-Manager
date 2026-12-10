import { BGG_THUMB_MIN_SIDE, coverSizeFor } from "@/lib/bggCover";
import { resizedCover, sharpLoads } from "@/lib/coverResize";

/**
 * Covers for the report image: fetched, sized and cached before drawing
 * (lib/coverResize), so the renderer never goes to the network.
 *
 * Measured, when Satori fetched covers itself: thumbnails one at a time
 * (~0.2s each, ~8s for a 41-row list, every render), and originals decoded at
 * full size (59 KB – 2.3 MB each, ~18s for 12 covers). Now every cover is
 * read from the smallest BGG size that is big enough and resized to one of
 * COVER_SIZES: a handful of variants per cover serves every layout and format.
 */

export interface CoverSource { thumbnail: string | null; image: string | null }

/**
 * The cover drawn with its larger side at `drawnPx`, as a data URI; null when
 * there is none or it can't be fetched (the renderer draws the name instead,
 * and the next render tries again). Without sharp: the source URL, which
 * Satori fetches itself (slow, but right).
 */
export async function coverFor(c: CoverSource, drawnPx: number): Promise<string | null> {
  const url = (drawnPx <= BGG_THUMB_MIN_SIDE && c.thumbnail) || c.image || c.thumbnail;
  if (!url) return null;
  if (!(await sharpLoads())) return url;
  try {
    return await resizedCover(url, coverSizeFor(drawnPx), "contain");
  } catch (err) {
    console.error("[report] cover unavailable:", url, err);
    return null;
  }
}
