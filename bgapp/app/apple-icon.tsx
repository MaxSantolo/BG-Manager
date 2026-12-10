import { ImageResponse } from "next/og";
import { BRAND, diceMarkSvg } from "@/lib/brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// Stesso disegno del favicon, a tutto quadrato: iOS arrotonda gli angoli da sé
// (angoli trasparenti diventerebbero neri sulla schermata Home).
const mark = `data:image/svg+xml;base64,${Buffer.from(
  diceMarkSvg({ plate: BRAND.navy, plateRadius: 0, tile: BRAND.tile, pip: BRAND.azure }),
).toString("base64")}`;

export default function AppleIcon() {
  return new ImageResponse(
    <img src={mark} width={size.width} height={size.height} alt="" />,
    { ...size },
  );
}
