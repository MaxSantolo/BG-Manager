/**
 * BGG lets a collection hold several entries for the same game. Here a game
 * is one row per BGG id (no second copies), so several entries are always a
 * leftover: exactly one of them stands for the row, chosen by this rule
 * wherever the collection is read or written (sync, lookup before a create).
 * Choosing differently in different places is what made collId and status
 * flip between the copies from one sync to the next.
 *
 * The rule: the entry the row is already linked to, if it is still there;
 * otherwise the oldest one (lowest collid). Entries without a collid come last.
 */
export function pickCollectionEntry<T extends { collId: number | null }>(
  entries: readonly T[],
  linkedCollId: number | null,
): T {
  if (!entries.length) throw new Error("pickCollectionEntry: no entries");
  const linked = linkedCollId != null ? entries.find(e => e.collId === linkedCollId) : undefined;
  if (linked) return linked;
  return [...entries].sort((a, b) => (a.collId ?? Infinity) - (b.collId ?? Infinity))[0];
}
