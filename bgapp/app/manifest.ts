import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BG Manager",
    short_name: "BG Manager",
    description: "Gestisci la tua collezione di giochi da tavolo",
    start_url: "/collection",
    display: "standalone",
    background_color: BRAND.deep,
    theme_color: BRAND.navy,
    icons: [
      {
        src: "/icon",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
