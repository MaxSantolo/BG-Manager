import { unstable_cache } from "next/cache";

/**
 * Covers for the report image: fetched, sized and cached here, before drawing,
 * so the renderer never goes to the network.
 *
 * Measured, when Satori fetched covers itself: thumbnails one at a time
 * (~0.2s each, ~8s for a 41-row list, every render), and originals decoded at
 * full size (59 KB – 2.3 MB each, ~18s for 12 covers). Now every cover is
 * read from the smallest BGG size that is big enough, resized to a size
 * bucket, and kept for a month as a small JPEG data URI: a handful of variants
 * per cover serves every layout and format.
 */

/** BGG's thumbnail fits 200×150, so its larger side is at least 150px. */
const THUMB_PX = 150;
const BUCKETS = [64, 128, 240, 360, 540, 720, 1080];
const MONTH = 60 * 60 * 24 * 30;

const bucketFor = (px: number) => BUCKETS.find(b => b >= px) ?? BUCKETS[BUCKETS.length - 1];

// Loaded once; null when the module can't load here (logged once).
let sharpModule: Promise<unknown> | undefined;
const sharpLoads = () =>
  (sharpModule ??= import("sharp").catch(err => {
    console.error("[report] sharp unavailable, the renderer fetches covers itself:", err);
    return null;
  }));

/**
 * JPEG data URI of `url` fitted inside px×px. Throws on any failure, so that
 * nothing but a real cover is cached.
 */
const sized = unstable_cache(
  async (url: string, px: number): Promise<string> => {
    // The source (up to a few MB) is read once and not kept: only the result is cached.
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { default: sharp } = await import("sharp");
    const out = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize({ width: px, height: px, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  },
  ["report-cover-v2"],
  { revalidate: MONTH },
);

export interface CoverSource { thumbnail: string | null; image: string | null }

/**
 * The cover drawn with its larger side at `drawnPx`, as a data URI; null when
 * there is none or it can't be fetched (the renderer draws the name instead,
 * and the next render tries again). Without sharp: the source URL, which
 * Satori fetches itself (slow, but right).
 */
export async function coverFor(c: CoverSource, drawnPx: number): Promise<string | null> {
  const url = (drawnPx <= THUMB_PX && c.thumbnail) || c.image || c.thumbnail;
  if (!url) return null;
  if (!(await sharpLoads())) return url;
  try {
    return await sized(url, bucketFor(drawnPx));
  } catch (err) {
    console.error("[report] cover unavailable:", url, err);
    return null;
  }
}
