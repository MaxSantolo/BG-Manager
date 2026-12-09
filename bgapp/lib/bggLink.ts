import { BggUnavailableError, LINKABLE_BGG_TYPES, lookupBggGame } from "@/lib/bgg";
import { findBggConflict } from "@/lib/dupCheck";

/**
 * The one gate for a bggId a client sends: every route that writes
 * Game.bggId or WishlistGame.bggId from a request goes through here, so no
 * write path can store an id the rest of the app can't follow.
 */

export type BggLinkRefusal = { status: number; body: { error: string; [k: string]: unknown } };
export type BggLinkCheck = { ok: true; bggId: number | null } | ({ ok: false } & BggLinkRefusal);

/**
 * Request value → bggId. Absent/empty = no link (manual game). Anything
 * else must be a positive integer: parseInt("12abc") = 12 used to pass, and
 * parseInt("abc") = NaN reached Prisma as a 500.
 */
export function parseBggId(raw: unknown): { ok: true; bggId: number | null } | ({ ok: false } & BggLinkRefusal) {
  if (raw == null || raw === "") return { ok: true, bggId: null };
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return refuse(400, `Id BGG non valido: ${String(raw)}`);
  return { ok: true, bggId: n };
}

/**
 * Does `bggId` name a BGG thing of a linkable type? Fails closed: when BGG
 * can't answer, the link is refused (503) rather than stored unverified.
 */
export async function verifyBggType(bggId: number): Promise<BggLinkRefusal | null> {
  let thing;
  try {
    thing = await lookupBggGame(bggId);
  } catch (err) {
    if (!(err instanceof BggUnavailableError)) throw err;
    return { status: 503, body: { error: `BGG non risponde, non posso verificare il gioco #${bggId}. Riprova tra poco.` } };
  }
  if (!thing) return { status: 400, body: { error: `Su BGG non esiste nessun oggetto #${bggId}.` } };
  if (!LINKABLE_BGG_TYPES.includes(thing.bggType)) {
    return {
      status: 400,
      body: { error: `Su BGG #${bggId} è «${thing.name}», un oggetto di tipo ${thing.bggType}: si collegano solo giochi da tavolo ed espansioni.` },
    };
  }
  return null;
}

/**
 * Full check for a link a route is about to write. `current` is the row's
 * stored bggId: an unchanged link was accepted when it was made, so it is not
 * re-verified (an edit must not depend on BGG being up). A new link must be
 * free across collection and wishlist (dupCheck, 409) and of a linkable type.
 */
export async function checkBggLink(
  raw: unknown,
  opts: { current?: number | null; ignore?: { collectionId?: number; wishlistId?: number } } = {}
): Promise<BggLinkCheck> {
  const parsed = parseBggId(raw);
  if (!parsed.ok || parsed.bggId == null || parsed.bggId === opts.current) return parsed;

  const conflict = await findBggConflict(parsed.bggId, opts.ignore);
  if (conflict) return { ok: false, status: 409, body: { error: "duplicate", existing: conflict } };

  const refusal = await verifyBggType(parsed.bggId);
  if (refusal) return { ok: false, ...refusal };
  return parsed;
}

function refuse(status: number, error: string): { ok: false } & BggLinkRefusal {
  return { ok: false, status, body: { error } };
}
