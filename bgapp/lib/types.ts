export type GameType = "Base" | "Espansione" | "Base + Espansione";
export type InsertStatus = "Sì" | "No" | "NA";

export const GAME_TYPES: GameType[] = ["Base", "Espansione", "Base + Espansione"];

/** BGG's type for an expansion: the thing type and the collection subtype alike. */
export const BGG_EXPANSION = "boardgameexpansion";

/**
 * The type of a game created from a BGG link: BGG decides Base or Espansione.
 * Every creation path uses it (sync import, ensure-guest, the form when a BGG
 * game is picked). Only at creation: an existing row's type may be a manual
 * choice BGG cannot express ("Base + Espansione"), so nothing rewrites it.
 */
export function gameTypeFromBgg(bggType: string): GameType {
  return bggType === BGG_EXPANSION ? "Espansione" : "Base";
}
export const INSERT_OPTIONS: InsertStatus[] = ["Sì", "No", "NA"];
