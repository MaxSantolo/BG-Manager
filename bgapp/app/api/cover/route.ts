import { NextRequest } from "next/server";
import { BGG_IMAGES, isCoverSize } from "@/lib/bggCover";
import { dataUriBytes, resizedCover, sharpLoads } from "@/lib/coverResize";

/**
 * A BGG cover resized for the screen: `p` is its path on BGG's image host,
 * `w` one of COVER_SIZES, `fit=cover` when the box is filled. The URLs come
 * from lib/bggCover.coverImage. Only BGG's host and only the fixed sizes:
 * this is not an open proxy, and each cover has a handful of variants.
 * The URL names the source exactly (BGG's paths change with the picture), so
 * the browser keeps the answer for good.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const size = Number(q.get("w"));
  const fit = q.get("fit") === "cover" ? "cover" : "contain";
  const path = q.get("p") ?? "";
  let src: URL | null = null;
  try { src = new URL(path, BGG_IMAGES); } catch { /* below */ }
  // A picture's path on BGG's host: not the host's root, not another host.
  if (!src || !/^\/[^/]/.test(path) || src.origin !== BGG_IMAGES || !isCoverSize(size)) {
    return new Response("Bad request", { status: 400 });
  }
  if (!(await sharpLoads())) return Response.redirect(src, 307);

  try {
    const { type, bytes } = dataUriBytes(await resizedCover(src.href, size, fit));
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch (err) {
    console.error("[cover] unavailable:", src.href, err);
    return new Response("Cover unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
