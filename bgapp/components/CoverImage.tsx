import type { CSSProperties, ReactNode } from "react";
import RemoteImage from "@/components/RemoteImage";
import { coverImage, type CoverFields, type CoverFit } from "@/lib/bggCover";

/**
 * A game's cover on screen: the one way the app draws one. The box is a
 * square of `size` css px, and that number is also what decides which
 * picture to load (lib/bggCover.coverImage): the box and its cover can't
 * drift apart. Without a cover it draws `fallback`; "box" is an empty tile
 * of the same size.
 * A fluid box (the covers wall) passes `sizes` instead: `className` sizes it,
 * and `size` is the largest it gets.
 */
export default function CoverImage({
  cover, size, fit = "contain", sizes, alt = "", className = "", eager, fallback = null,
}: {
  cover: CoverFields;
  size: number;
  fit?: CoverFit;
  sizes?: string;
  alt?: string;
  className?: string;
  eager?: boolean;
  fallback?: ReactNode | "box";
}) {
  const img = coverImage(cover, size, fit, sizes);
  const box: CSSProperties | undefined = sizes ? undefined : { width: size, height: size };
  if (!img) {
    return fallback === "box"
      ? <span className={`block ${className}`} style={{ ...box, backgroundColor: "var(--bg-elevated)" }} />
      : fallback;
  }
  return <RemoteImage {...img} alt={alt} eager={eager} className={className} style={{ ...box, objectFit: fit }} />;
}
