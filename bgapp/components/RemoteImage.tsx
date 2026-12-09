import type { CSSProperties } from "react";

/**
 * Every image the app doesn't bundle: BGG covers and avatars, place photos,
 * the generated report. The one place that decides how they load: lazy and
 * async by default, `eager` for the image that is the page's main content.
 *
 * A plain <img>, on purpose: next/image would route each one through
 * Vercel's optimizer, a metered quota. The no-img-element rule stays on for
 * the rest of the app, so a new raw <img> is flagged and comes here.
 * Which of BGG's two cover sizes to pass: lib/bggCover.screenCover.
 */
export default function RemoteImage({
  src, alt = "", className, style, width, height, eager = false, onLoad, onError,
}: {
  src: string;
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
    <img src={src} alt={alt} className={className} style={style} width={width} height={height}
      loading={eager ? "eager" : "lazy"} decoding="async" onLoad={onLoad} onError={onError} />
  );
}
