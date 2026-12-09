import type { CSSProperties } from "react";

/**
 * Every image the app loads from another site: BGG covers and avatars, place
 * photos. The one place that decides how they load: lazy and async by
 * default, `eager` for the image that is the page's main content.
 *
 * A plain <img>, on purpose: these come from CDNs that already serve sized
 * variants (BGG's cf.geekdo-images.com), and next/image would route each one
 * through Vercel's optimizer, a metered quota. The no-img-element rule stays
 * on for the rest of the app, so a new raw <img> is flagged and comes here.
 */
export default function RemoteImage({
  src, alt = "", className, style, width, height, eager = false,
}: {
  src: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  eager?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the policy above
    <img src={src} alt={alt} className={className} style={style} width={width} height={height}
      loading={eager ? "eager" : "lazy"} decoding="async" />
  );
}
