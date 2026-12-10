import { decodeHTMLStrict, decodeXML } from "entities";
import { BGG_EXPANSION } from "@/lib/types";

export interface BggSearchResult {
  id: number;
  name: string;
  yearPublished?: number;
}

export interface BggGameDetail {
  id: number;
  /** BGG's thing type ("boardgame", "rpgitem"…): see LINKABLE_BGG_TYPES. */
  bggType: string;
  name: string;
  yearPublished?: number;
  description?: string;
  thumbnail?: string;
  image?: string;
  minPlayers?: number;
  maxPlayers?: number;
  playTime?: number;
  minAge?: number;
  bggRating?: number;
  bggWeight?: number;
  designers?: string[];
  categories?: string[];
  mechanics?: string[];
}

const BGG_BASE = "https://boardgamegeek.com/xmlapi2";

/**
 * The BGG thing types a Game or WishlistGame may link to: what the search
 * offers and what the collection sync downloads. An id of any other type
 * (an RPG item, a video game) is invisible to the sync and its BGG entry
 * can't be reconciled, so lib/bggLink refuses it on every write.
 */
export const LINKABLE_BGG_TYPES: readonly string[] = ["boardgame", BGG_EXPANSION];

/** BGG could not answer (HTTP error, rate limit, network): not the same as "no such id". */
export class BggUnavailableError extends Error {}
// Read the token from the environment only — never bake a key into the bundle.
// Without one we simply send no Authorization header (the xmlapi2 read endpoints
// still answer unauthenticated for most calls).
const BGG_TOKEN = process.env.BGG_API_KEY ?? "";
export const bggHeaders: Record<string, string> = BGG_TOKEN
  ? { Authorization: `Bearer ${BGG_TOKEN}` }
  : {};

// ── Search ────────────────────────────────────────────────────────────────────

export async function searchBgg(query: string): Promise<BggSearchResult[]> {
  const url = `${BGG_BASE}/search?query=${encodeURIComponent(query)}&type=${LINKABLE_BGG_TYPES.join(",")}`;
  const res = await fetch(url, { headers: bggHeaders, next: { revalidate: 3600 } });
  if (!res.ok) return [];

  const xml = await res.text();
  const results: BggSearchResult[] = [];
  // BGG lists a game that is also filed as an expansion twice (type="boardgame"
  // and type="boardgameexpansion", same id): without this the picker shows
  // duplicates and React warns about repeated keys.
  const seen = new Set<number>();

  const itemMatches = xml.matchAll(/<item type="boardgame[^"]*" id="(\d+)">([\s\S]*?)<\/item>/g);
  for (const match of itemMatches) {
    const id = parseInt(match[1]);
    if (seen.has(id)) continue;
    seen.add(id);
    const inner = match[2];
    const nameMatch = inner.match(/<name type="primary"[^/]*value="([^"]+)"/);
    const yearMatch = inner.match(/<yearpublished value="(\d+)"/);
    if (nameMatch) {
      results.push({
        id,
        name: decodeXmlEntities(nameMatch[1]),
        yearPublished: yearMatch ? parseInt(yearMatch[1]) : undefined,
      });
    }
  }

  // Rank by relevance so a short exact name (e.g. "ICE") floats to the top
  // instead of being buried among the many titles that merely contain it —
  // otherwise it can fall outside the result cap entirely.
  const q = query.trim().toLowerCase();
  const rank = (name: string) => {
    const n = name.toLowerCase();
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.includes(q)) return 2;
    return 3;
  };
  results.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  return results.slice(0, 50);
}

// ── Game detail ───────────────────────────────────────────────────────────────

/** Lenient: null for "not found" and for "BGG unavailable" alike. Writes that link an id use lookupBggGame. */
export async function getBggGame(id: number): Promise<BggGameDetail | null> {
  try {
    return await lookupBggGame(id);
  } catch {
    return null;
  }
}

/**
 * Any BGG thing, whatever its type (bggType says which). null when BGG has no
 * item with that id; throws BggUnavailableError when BGG can't answer, so a
 * caller that must decide (lib/bggLink) never takes an outage for a verdict.
 */
export async function lookupBggGame(id: number): Promise<BggGameDetail | null> {
  const url = `${BGG_BASE}/thing?id=${id}&stats=1`;
  let res: Response;
  try {
    res = await fetch(url, { headers: bggHeaders, next: { revalidate: 86400 } });
  } catch (err) {
    throw new BggUnavailableError(`BGG non raggiungibile: ${(err as Error).message}`);
  }
  if (!res.ok) throw new BggUnavailableError(`BGG ha risposto ${res.status}`);

  const xml = await res.text();

  const bggType   = xml.match(/<item\s+type="([^"]+)"/)?.[1];
  const nameMatch = xml.match(/<name type="primary"[^/]*value="([^"]+)"/);
  if (!bggType || !nameMatch) return null;

  const yearMatch   = xml.match(/<yearpublished value="(\d+)"/);
  const thumbMatch  = xml.match(/<thumbnail>([\s\S]*?)<\/thumbnail>/);
  const imageMatch  = xml.match(/<image>([\s\S]*?)<\/image>/);
  const minPMatch   = xml.match(/<minplayers value="(\d+)"/);
  const maxPMatch   = xml.match(/<maxplayers value="(\d+)"/);
  const timeMatch   = xml.match(/<maxplaytime value="(\d+)"/);
  const ratingMatch = xml.match(/<average value="([0-9.]+)"/);
  const weightMatch = xml.match(/<averageweight value="([0-9.]+)"/);
  const descMatch   = xml.match(/<description>([\s\S]*?)<\/description>/);

  const designers: string[] = [];
  for (const m of xml.matchAll(/<link type="boardgamedesigner"[^/]*value="([^"]+)"/g)) {
    designers.push(decodeXmlEntities(m[1]));
  }

  const categories: string[] = [];
  for (const m of xml.matchAll(/<link type="boardgamecategory"[^/]*value="([^"]+)"/g)) {
    categories.push(decodeXmlEntities(m[1]));
  }

  const mechanics: string[] = [];
  for (const m of xml.matchAll(/<link type="boardgamemechanic"[^/]*value="([^"]+)"/g)) {
    mechanics.push(decodeXmlEntities(m[1]));
  }

  const rawDesc = descMatch?.[1]?.trim() ?? "";
  const description = rawDesc ? htmlToText(decodeXmlEntities(rawDesc)) || undefined : undefined;

  return {
    id,
    bggType,
    name: decodeXmlEntities(nameMatch[1]),
    yearPublished: yearMatch ? parseInt(yearMatch[1]) : undefined,
    thumbnail: thumbMatch?.[1]?.trim() || undefined,
    image: imageMatch?.[1]?.trim() || undefined,
    minPlayers: minPMatch ? parseInt(minPMatch[1]) : undefined,
    maxPlayers: maxPMatch ? parseInt(maxPMatch[1]) : undefined,
    playTime: timeMatch ? parseInt(timeMatch[1]) : undefined,
    bggRating: ratingMatch ? parseFloat(ratingMatch[1]) : undefined,
    bggWeight: weightMatch ? parseFloat(weightMatch[1]) : undefined,
    description,
    designers,
    categories,
    mechanics,
  };
}

// ── Users ─────────────────────────────────────────────────────────────────────

export interface BggUserInfo {
  exists: boolean;
  id: number | null;
  avatarUrl: string | null;
  fullName: string | null;
}

/**
 * Looks up a BGG account. Users without a picture report avatarlink="N/A",
 * and an unknown username comes back with an empty name attribute.
 */
export async function getBggUser(username: string): Promise<BggUserInfo> {
  const res = await fetch(`${BGG_BASE}/user?name=${encodeURIComponent(username)}`, {
    headers: bggHeaders,
    next: { revalidate: 86400 },
  });
  if (!res.ok) return { exists: false, id: null, avatarUrl: null, fullName: null };

  const xml = await res.text();
  const id = xml.match(/<user\s[^>]*\bid="(\d+)"/)?.[1];
  if (!id || id === "0") return { exists: false, id: null, avatarUrl: null, fullName: null };

  const rawAvatar = xml.match(/<avatarlink\s+value="([^"]*)"/)?.[1] ?? "";
  const avatarUrl = !rawAvatar || rawAvatar === "N/A"
    ? null
    : rawAvatar.startsWith("//") ? `https:${rawAvatar}` : rawAvatar;

  const first = decodeXmlEntities(xml.match(/<firstname\s+value="([^"]*)"/)?.[1] ?? "");
  const last  = decodeXmlEntities(xml.match(/<lastname\s+value="([^"]*)"/)?.[1] ?? "");
  const fullName = [first, last].filter(Boolean).join(" ") || null;

  return { exists: true, id: Number(id), avatarUrl, fullName };
}

// ── Utilities ─────────────────────────────────────────────────────────────────

/**
 * BGG XML text has two encoding layers, decoded in two explicit steps:
 * - XML: every attribute and element text (names, designers, play fields).
 *   One pass: decoding twice would turn a literal "&lt;" into "<".
 * - HTML: only `<description>` is HTML inside the XML text, so its entities
 *   (`&amp;rsquo;` on the wire → `&rsquo;` → ’) need the full HTML table:
 *   see htmlToText. Hand-written tables missed most of it (&mdash;, &eacute;…).
 */
export function decodeXmlEntities(str: string): string {
  return decodeXML(str);
}

/**
 * HTML (already XML-decoded) → plain text: tags out first, then entities, so
 * markup written as text ("&lt;b&gt;") survives as text. Strict mode decodes
 * only entities closed by ";" — legacy forms would turn "R&notes" into "R¬es".
 */
export function htmlToText(html: string): string {
  return decodeHTMLStrict(html.replace(/<[^>]+>/g, "")).trim();
}
