import { unstable_cache } from "next/cache";
import type { CoverFit, CoverSize } from "@/lib/bggCover";

/**
 * Covers resized on the server, for the screen (/api/cover) and the report
 * image (lib/reportCovers): fetched, resized to one of COVER_SIZES and kept
 * for a month as a small data URI. The source (up to a few MB) is read once
 * and not kept: only the result is cached.
 */

const MONTH = 60 * 60 * 24 * 30;

// Loaded once; null when the module can't load here (logged once).
let sharpModule: Promise<unknown> | undefined;
export const sharpLoads = () =>
  (sharpModule ??= import("sharp").catch(err => {
    console.error("[cover] sharp unavailable, covers are served unresized:", err);
    return null;
  }));

/**
 * `url` resized so that its side fits `size` (as `fit` draws it), as a data
 * URI. JPEG, unless the cover has transparent pixels: those stay PNG, since
 * JPEG would paint them black. Throws on any failure, so that nothing but a
 * real cover is cached.
 */
export const resizedCover = unstable_cache(
  async (url: string, size: CoverSize, fit: CoverFit): Promise<string> => {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { default: sharp } = await import("sharp");
    const img = sharp(Buffer.from(await res.arrayBuffer())).resize({
      width: size, height: size, fit: fit === "cover" ? "outside" : "inside", withoutEnlargement: true,
    });
    const transparent = (await img.metadata()).hasAlpha && !(await img.clone().stats()).isOpaque;
    const out = transparent
      ? await img.png({ compressionLevel: 9 }).toBuffer()
      : await img.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return `data:image/${transparent ? "png" : "jpeg"};base64,${out.toString("base64")}`;
  },
  ["cover-v3"],
  { revalidate: MONTH },
);

export function dataUriBytes(uri: string): { type: string; bytes: Buffer } {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=]*)$/.exec(uri);
  if (!m) throw new Error("not a base64 data URI");
  return { type: m[1], bytes: Buffer.from(m[2], "base64") };
}
