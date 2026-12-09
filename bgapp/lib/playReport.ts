import { prisma } from "@/lib/prisma";
import { getBggGame } from "@/lib/bgg";
import { imageRatio } from "@/lib/imageSize";

export interface ReportGame {
  key: string;
  name: string;
  thumbnail: string | null;
  image: string | null;
  plays: number;
  /** Recorded play time in the period (duration × quantity); 0 when none was logged. */
  minutes: number;
  /**
   * First played ever inside the period: no earlier play of this game, and not
   * marked "già giocato" (Game.playedBefore, the same override "mai giocati" honours).
   */
  isNew: boolean;
  /** width / height of the cover, so it can be laid out without cropping. */
  ratio: number;
}

export interface PlayReport {
  from: string;
  to: string;
  totalPlays: number;
  totalGames: number;
  totalMinutes: number;
  /** Games of the period that are new (see ReportGame.isNew). */
  totalNew: number;
  games: ReportGame[];
}

/**
 * Looks up covers for games with no local record. getBggGame caches for a day,
 * so a repeated report costs nothing; batched to stay polite to BGG and inside
 * the function timeout.
 */
async function fillMissingCovers(grouped: Map<string, ReportGame>, needed: Map<string, number>) {
  const entries = [...needed.entries()];
  const BATCH = 6;

  for (let i = 0; i < entries.length; i += BATCH) {
    await Promise.all(entries.slice(i, i + BATCH).map(async ([key, bggId]) => {
      try {
        const detail = await getBggGame(bggId);
        const target = grouped.get(key);
        if (detail && target) {
          target.thumbnail = detail.thumbnail ?? target.thumbnail;
          target.image     = detail.image ?? target.image;
        }
      } catch {
        // a missing cover just renders as a placeholder tile
      }
    }));
  }
}

/** Measures every cover so the collage can preserve each one's proportions. */
async function measureCovers(grouped: Map<string, ReportGame>) {
  const entries = [...grouped.values()].filter(g => g.thumbnail);
  const BATCH = 12;
  for (let i = 0; i < entries.length; i += BATCH) {
    await Promise.all(entries.slice(i, i + BATCH).map(async g => {
      g.ratio = await imageRatio(g.thumbnail!);
    }));
  }
}

/** Inclusive of the whole `to` day, which is what a person means by a range. */
function dayBounds(from: string, to: string) {
  return {
    gte: new Date(`${from}T00:00:00.000Z`),
    lte: new Date(`${to}T23:59:59.999Z`),
  };
}

/**
 * Games played in a period, most-played first, with a cover resolved from the
 * collection. Plays are grouped by the game they point at — falling back to the
 * BGG id and finally the recorded name, so guest games and one-offs still count.
 */
export async function buildPlayReport(from: string, to: string): Promise<PlayReport> {
  const plays = await prisma.play.findMany({
    where:  { date: dayBounds(from, to) },
    select: { quantity: true, duration: true, gameId: true, bggGameId: true, gameName: true },
  });

  // One lookup for every game these plays could refer to.
  const gameIds  = [...new Set(plays.map(p => p.gameId).filter((v): v is number => v != null))];
  const bggIds   = [...new Set(plays.map(p => p.bggGameId).filter((v): v is number => v != null))];
  const covers = await prisma.game.findMany({
    where:  { OR: [{ id: { in: gameIds } }, { bggId: { in: bggIds } }] },
    select: { id: true, bggId: true, name: true, thumbnail: true, image: true, playedBefore: true },
  });
  const byId    = new Map(covers.map(g => [g.id, g]));
  const byBggId = new Map(covers.filter(g => g.bggId != null).map(g => [g.bggId!, g]));

  // One identity rule for every play, in the period or before it: the game it
  // points at, else its BGG id, else the recorded name (guest games, one-offs).
  type PlayRef = { gameId: number | null; bggGameId: number | null; gameName: string };
  const resolve = (p: PlayRef) => {
    const game = (p.gameId != null ? byId.get(p.gameId) : undefined)
      ?? (p.bggGameId != null ? byBggId.get(p.bggGameId) : undefined);
    const key = game ? `g${game.id}` : (p.bggGameId ? `b${p.bggGameId}` : `n${p.gameName}`);
    return { game, key };
  };

  // Which of these games were already played before the period: same identity
  // rule, so a play linked only by BGG id still counts for its game.
  const names = [...new Set(plays.filter(p => p.gameId == null && p.bggGameId == null).map(p => p.gameName))];
  const earlier = await prisma.play.findMany({
    where: {
      date: { lt: dayBounds(from, to).gte },
      OR: [
        { gameId: { in: [...gameIds, ...covers.map(g => g.id)] } },
        { bggGameId: { in: [...bggIds, ...covers.flatMap(g => (g.bggId != null ? [g.bggId] : []))] } },
        { gameId: null, bggGameId: null, gameName: { in: names } },
      ],
    },
    select: { gameId: true, bggGameId: true, gameName: true },
  });
  const playedEarlier = new Set(earlier.map(p => resolve(p).key));

  const grouped = new Map<string, ReportGame>();
  const needsCover = new Map<string, number>();   // key -> bggId
  let totalPlays = 0, totalMinutes = 0;

  for (const p of plays) {
    const { game, key } = resolve(p);
    const prev = grouped.get(key);
    grouped.set(key, {
      key,
      name:      game?.name ?? p.gameName,
      thumbnail: game?.thumbnail ?? null,
      image:     game?.image ?? null,
      plays:     (prev?.plays ?? 0) + p.quantity,
      minutes:   (prev?.minutes ?? 0) + (p.duration ?? 0) * p.quantity,
      isNew:     !playedEarlier.has(key) && !game?.playedBefore,
      ratio:     prev?.ratio ?? 1,
    });

    // Played but not owned: no local row to take a cover from, so ask BGG.
    if (!game?.thumbnail && p.bggGameId) needsCover.set(key, p.bggGameId);

    totalPlays   += p.quantity;
    totalMinutes += (p.duration ?? 0) * p.quantity;
  }

  await fillMissingCovers(grouped, needsCover);
  await measureCovers(grouped);

  const games = [...grouped.values()].sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name));

  const totalNew = games.filter(g => g.isNew).length;
  return { from, to, totalPlays, totalGames: games.length, totalMinutes, totalNew, games };
}
