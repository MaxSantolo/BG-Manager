import { BRAND, diceMarkSvg } from "@/lib/brand";

// Favicon vettoriale generato dal disegno unico del marchio (lib/brand.ts):
// prima era un icon.svg statico con i colori scritti a mano.
export const contentType = "image/svg+xml";

export default function Icon() {
  return new Response(diceMarkSvg({ plate: BRAND.navy, tile: BRAND.tile, pip: BRAND.azure }), {
    headers: { "Content-Type": contentType },
  });
}
