import type { CSSProperties } from "react";

/**
 * Every image the app doesn't bundle: BGG covers and avatars, place photos,
 * the generated report. The one place that decides how they load: lazy and
 * async by default, `eager` for the image that is the page's main content.
 *
 * A plain <img>, on purpose: next/image would route each one through
 * Vercel's optimizer, a metered quota. The no-img-element rule stays on for
 * the rest of the app, so a new raw <img> is flagged and comes here.
 * A game's cover doesn't come here directly: it goes through CoverImage,
 * which decides the sizes to offer (lib/bggCover.coverImage).
 */
export default function RemoteImage({
  src, srcSet, sizes, alt = "", className, style, width, height, eager = false, onLoad, onError,
}: {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  eager?: boolean;
  onLoad?: () => void;
  onError?: () => void;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the policy above
    <img srcSet={srcSet} sizes={sizes} src={src} alt={alt} className={className} style={style} width={width} height={height}
      loading={eager ? "eager" : "lazy"} decoding="async" onLoad={onLoad} onError={onError} />
  );
}
