import { decodeXmlEntities } from "@/lib/bgg";

/**
 * BGG plays as the xmlapi2 `plays` endpoint returns them, plus the one
 * definition of "the same play" for everything that has to recognise a play
 * BGG already holds without knowing its id: the sync, adopting a play that a
 * timed-out push created, and the outbox, looking before it creates.
 */

export interface BggPlay {
  bggPlayId: number;
  date: string;
  quantity: number;
  duration: number | null;
  location: string | null;
  notes: string | null;
  incomplete: boolean;
  gameName: string;
  bggGameId: number | null;
  players: { name: string; username: string; score: string; win: boolean; color: string; team: string }[];
}

/** An attribute's text, entity-decoded like every other string read from BGG XML. */
function attr(attrs: string, name: string): string {
  return decodeXmlEntities(attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "");
}

export function parsePlaysXml(xml: string): { total: number; plays: BggPlay[] } {
  const totalMatch = xml.match(/\btotal="(\d+)"/);
  const total = totalMatch ? parseInt(totalMatch[1]) : 0;
  const plays: BggPlay[] = [];

  const playRegex = /<play\s((?:[^>"]|"[^"]*")*?)>([\s\S]*?)<\/play>/g;
  let m: RegExpExecArray | null;

  while ((m = playRegex.exec(xml)) !== null) {
    const attrs = m[1], body = m[2];
    const id = parseInt(attrs.match(/\bid="(\d+)"/)?.[1] ?? "0");
    if (!id) continue;

    const itemMatch = body.match(/<item\s[^>]*\bname="([^"]+)"[^>]*\bobjectid="(\d+)"/);
    const gameName  = itemMatch ? decodeXmlEntities(itemMatch[1]) : "";
    const bggGameId = itemMatch ? parseInt(itemMatch[2]) || null : null;
    const notes     = decodeXmlEntities(body.match(/<comments>([\s\S]*?)<\/comments>/)?.[1]?.trim() ?? "") || null;

    const players: BggPlay["players"] = [];
    const playerRegex = /<player\s((?:[^>"]|"[^"]*")*?)(?:\/>|>)/g;
    let pm: RegExpExecArray | null;
    while ((pm = playerRegex.exec(body)) !== null) {
      const pa = pm[1];
      const name = attr(pa, "name");
      if (name) players.push({
        name, username: attr(pa, "username"), score: attr(pa, "score"),
        win: /\bwin="1"/.test(pa), color: attr(pa, "color"), team: attr(pa, "team"),
      });
    }

    plays.push({
      bggPlayId: id, date: attrs.match(/\bdate="([^"]+)"/)?.[1] ?? "",
      quantity: parseInt(attrs.match(/\bquantity="(\d+)"/)?.[1] ?? "1") || 1,
      duration: parseInt(attrs.match(/\blength="(\d+)"/)?.[1] ?? "0") || null,
      location: attr(attrs, "location") || null,
      incomplete: /\bincomplete="1"/.test(attrs),
      gameName, bggGameId, notes, players,
    });
  }
  return { total, plays };
}

/**
 * What makes two plays the same one when no id links them: game, calendar day,
 * quantity and the set of player names (case and order ignored). Scores, notes
 * and winners are left out on purpose: they are what a later edit changes.
 */
export function playIdentity(p: { bggGameId: number | null; day: string; quantity: number; names: string[] }): string {
  const names = p.names.map(n => n.trim().toLowerCase()).filter(Boolean).sort();
  return JSON.stringify([p.bggGameId, p.day.slice(0, 10), p.quantity, names]);
}

/** Identity of a play as stored locally (players is the JSON column). */
export function localPlayIdentity(row: { bggGameId: number | null; date: Date; quantity: number; players: string | null }): string {
  let names: string[] = [];
  try {
    const parsed = row.players ? JSON.parse(row.players) : [];
    if (Array.isArray(parsed)) names = parsed.map((p: { name?: unknown }) => String(p?.name ?? ""));
  } catch { /* malformed players: identity by game, day and quantity only */ }
  return playIdentity({ bggGameId: row.bggGameId, day: row.date.toISOString(), quantity: row.quantity, names });
}

/** Identity of a play as BGG returns it. */
export function bggPlayIdentity(p: BggPlay): string {
  return playIdentity({ bggGameId: p.bggGameId, day: p.date, quantity: p.quantity, names: p.players.map(pl => pl.name) });
}
