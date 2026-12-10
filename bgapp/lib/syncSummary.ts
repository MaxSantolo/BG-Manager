import type { CollectionSyncResult, PlaysSyncResult } from "@/lib/bggSync";

/**
 * What a BGG sync changed, in words: the one summary for the sync button, the
 * auto-sync and the import. Each used to count on its own, and they drifted:
 * two of them left out the games updated from BGG (covers included), so a
 * sync that rewrote 49 covers said "Tutto già aggiornato".
 * Empty when the sync changed nothing.
 */
export function syncChanges(
  games?: Partial<CollectionSyncResult> | null,
  plays?: Partial<PlaysSyncResult> | null,
): string[] {
  const parts: string[] = [];
  const add = (n: number | undefined, one: string, many: string) => {
    if (n) parts.push(`${n} ${n === 1 ? one : many}`);
  };
  add(games?.imported, "nuovo gioco", "nuovi giochi");
  add(games?.statusChanged, "stato aggiornato", "stati aggiornati");
  add(games?.enriched, "gioco aggiornato da BGG", "giochi aggiornati da BGG");
  add(games?.wishlistImported, "gioco in desiderata", "giochi in desiderata");
  add(plays?.imported, "partita", "partite");
  return parts;
}
