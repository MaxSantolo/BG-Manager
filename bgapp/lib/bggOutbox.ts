import { prisma } from "@/lib/prisma";
import { prismaTx } from "@/lib/prismaTx";
import { bggHeaders } from "@/lib/bgg";
import {
  BggItemGoneError,
  BggNotConfiguredError,
  BggWriteError,
  bggPushResult,
  ensureCollectionItemOnBgg,
  savePlayToBgg,
  statusMapsToBgg,
  updateCollectionStatusOnBgg,
  withBggTimeout,
  type BggPush,
} from "@/lib/bggWrite";
import { bggPlayIdentity, localPlayIdentity, parsePlaysXml } from "@/lib/bggPlays";
import { toBggDate, toBggPlayers } from "@/lib/playPayload";

/**
 * Outbox for the changes BGG must receive.
 *
 * BGG is authoritative for a game's status and for a play's fields, so the
 * sync overwrites local rows with what BGG says: a local change whose push had
 * failed used to be undone by the next sync. Now every such change sets
 * `bggPendingAt` in the same write (the routes do it), and only a push that BGG
 * confirms clears it. While it is set, the sync pushes the row instead of
 * overwriting it (lib/bggSync).
 *
 * Invariants:
 * - bggPendingAt null ⇒ BGG holds what the row holds, or the row has nothing
 *   for BGG (no BGG id, or a status that maps to no BGG flag);
 * - one pusher per row: a push holds the row lock (FOR UPDATE SKIP LOCKED)
 *   across the BGG round-trip, so a route and the sync never push the same row
 *   at once, and a local write that lands meanwhile waits for the push to end;
 * - a create is preceded by a lookup that proves absence (collection:
 *   ensureCollectionItemOnBgg, plays: findOwnPlay), so a push that timed out
 *   after BGG had accepted it is adopted on retry instead of duplicated.
 */

const PUSH_TIMEOUT_MS = 12_000;

/** Room for the row lock and the final write around the BGG round-trip. */
const TX_MARGIN_MS = 5_000;

/** A deadline shared by a batch of pushes, so the sync can't spend its whole time cap on them. */
export class PushBudget {
  private constructor(private readonly deadline: number) {}

  static of(ms: number): PushBudget {
    return new PushBudget(Date.now() + ms);
  }

  /** How long the next push may take; 0 = the budget is spent. */
  slice(): number {
    return Math.max(0, Math.min(PUSH_TIMEOUT_MS, this.deadline - Date.now()));
  }
}

// ── Games ─────────────────────────────────────────────────────────────────────

/** Puts the status on BGG and returns the collection id, when BGG tells it. */
async function deliverGame(bggId: number, bggCollId: number | null, status: string): Promise<number | null> {
  if (bggCollId) {
    try {
      await updateCollectionStatusOnBgg(bggCollId, status);
      return bggCollId;
    } catch (err) {
      // Removed on BGG, or a stale id: find the entry again (or create it) below.
      if (!(err instanceof BggItemGoneError)) throw err;
    }
  }
  return ensureCollectionItemOnBgg(bggId, status);
}

/** Pushes a game's pending status to BGG. Never throws: the outcome is the reply's `bgg` field. */
export async function pushGame(id: number, budget?: PushBudget): Promise<BggPush> {
  const ms = budget ? budget.slice() : PUSH_TIMEOUT_MS;
  if (!ms) return { pushed: false, pending: true };
  try {
    return await prismaTx.$transaction(async (tx): Promise<BggPush> => {
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT "id" FROM "Game" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`;
      // Another push holds the row (it pushes the current state), or the row is gone.
      if (!locked.length) return { pushed: false, pending: true };

      const game = await tx.game.findUniqueOrThrow({
        where: { id },
        select: { bggPendingAt: true, bggId: true, bggCollId: true, status: true },
      });
      if (!game.bggPendingAt) return { pushed: true };   // already delivered by a concurrent push
      if (!game.bggId || !(await statusMapsToBgg(game.status))) {
        await tx.game.update({ where: { id }, data: { bggPendingAt: null } });
        return { pushed: false };
      }

      const collId = await withBggTimeout(deliverGame(game.bggId, game.bggCollId, game.status), ms);
      // Created, but BGG didn't give the id back: stay pending, so the next push
      // finds the entry by lookup and records the id (re-sending the same status).
      if (collId) await tx.game.update({ where: { id }, data: { bggPendingAt: null, bggCollId: collId } });
      return { pushed: true };
    }, { maxWait: TX_MARGIN_MS, timeout: ms + TX_MARGIN_MS });
  } catch (err) {
    return bggPushResult(err);
  }
}

// ── Plays ─────────────────────────────────────────────────────────────────────

interface PlayRow {
  bggPlayId: number | null;
  bggGameId: number;
  date: Date;
  quantity: number;
  duration: number | null;
  location: string | null;
  notes: string | null;
  incomplete: boolean;
  players: string | null;
}

/**
 * The play BGG already holds for this row without our knowing its id (a create
 * that timed out after BGG had saved it), or null when BGG confirms there is
 * none. A lookup that can't be read throws: creating on "don't know" is how
 * duplicates are made. BGG plays already linked to another local row are not
 * candidates, so two identical plays on the same day stay two.
 */
async function findOwnPlay(play: PlayRow, day: string): Promise<number | null> {
  const settings = await prisma.settings.findUnique({ where: { id: 1 }, select: { bggUsername: true } });
  const username = settings?.bggUsername?.trim();
  if (!username) throw new BggNotConfiguredError("Utente BGG non configurato: salvato solo in locale.");

  const url = `https://boardgamegeek.com/xmlapi2/plays?username=${encodeURIComponent(username)}`
    + `&type=thing&id=${play.bggGameId}&mindate=${day}&maxdate=${day}`;
  let xml = "";
  try {
    const res = await fetch(url, { cache: "no-store", headers: bggHeaders });
    if (res.status === 200) xml = await res.text();
  } catch { /* unreadable, handled below */ }
  // 202 (queued), an error page or a Cloudflare challenge are not a plays list.
  if (!/<plays\b/.test(xml)) throw new BggWriteError("Impossibile verificare le partite su BGG.");

  const mine = localPlayIdentity(play);
  const same = parsePlaysXml(xml).plays.filter(p => bggPlayIdentity(p) === mine).map(p => p.bggPlayId);
  if (!same.length) return null;
  const taken = await prisma.play.findMany({ where: { bggPlayId: { in: same } }, select: { bggPlayId: true } });
  const takenIds = new Set(taken.map(t => t.bggPlayId));
  return same.find(pid => !takenIds.has(pid)) ?? null;
}

/** Saves the row on BGG (update, adopt or create) and returns the BGG play id. */
async function deliverPlay(play: PlayRow): Promise<number> {
  const day = toBggDate(play.date);
  const bggPlayId = play.bggPlayId ?? (await findOwnPlay(play, day));
  let players: unknown = [];
  try { players = play.players ? JSON.parse(play.players) : []; } catch { /* sent without players */ }
  const saved = await savePlayToBgg({
    bggGameId:  play.bggGameId,
    bggPlayId,
    date:       day,
    quantity:   play.quantity,
    duration:   play.duration,
    location:   play.location,
    notes:      play.notes,
    incomplete: play.incomplete,
    players:    toBggPlayers(players),
  });
  return bggPlayId ?? saved;
}

/** Pushes a play's pending create/edit to BGG. Never throws: the outcome is the reply's `bgg` field. */
export async function pushPlay(id: number, budget?: PushBudget): Promise<BggPush> {
  const ms = budget ? budget.slice() : PUSH_TIMEOUT_MS;
  if (!ms) return { pushed: false, pending: true };
  try {
    return await prismaTx.$transaction(async (tx): Promise<BggPush> => {
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT "id" FROM "Play" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`;
      if (!locked.length) return { pushed: false, pending: true };

      const play = await tx.play.findUniqueOrThrow({ where: { id } });
      if (!play.bggPendingAt) return { pushed: true };
      if (!play.bggGameId) {
        await tx.play.update({ where: { id }, data: { bggPendingAt: null } });
        return { pushed: false };
      }

      const bggPlayId = await withBggTimeout(deliverPlay({ ...play, bggGameId: play.bggGameId }), ms);
      await tx.play.update({ where: { id }, data: { bggPlayId, bggPendingAt: null } });
      return { pushed: true };
    }, { maxWait: TX_MARGIN_MS, timeout: ms + TX_MARGIN_MS });
  } catch (err) {
    return bggPushResult(err);
  }
}

// ── Batch (sync) ──────────────────────────────────────────────────────────────

/** Pushes every pending game, oldest change first, while the budget lasts. */
export async function pushPendingGames(budget: PushBudget): Promise<void> {
  const rows = await prisma.game.findMany({
    where: { bggPendingAt: { not: null } },
    orderBy: { bggPendingAt: "asc" },
    select: { id: true },
  });
  for (const { id } of rows) {
    if (!budget.slice()) return;
    await pushGame(id, budget);
  }
}

/** Pushes every pending play, oldest change first, while the budget lasts. */
export async function pushPendingPlays(budget: PushBudget): Promise<void> {
  const rows = await prisma.play.findMany({
    where: { bggPendingAt: { not: null } },
    orderBy: { bggPendingAt: "asc" },
    select: { id: true },
  });
  for (const { id } of rows) {
    if (!budget.slice()) return;
    await pushPlay(id, budget);
  }
}

/** Changes still waiting for BGG, to tell the user after a sync. */
export async function countPending(): Promise<number> {
  const [games, plays] = await Promise.all([
    prisma.game.count({ where: { bggPendingAt: { not: null } } }),
    prisma.play.count({ where: { bggPendingAt: { not: null } } }),
  ]);
  return games + plays;
}
