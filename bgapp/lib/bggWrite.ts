import { prisma } from "@/lib/prisma";
import { bggLogin } from "@/lib/bggAuth";
import { getBggUser } from "@/lib/bgg";
import { flagsForStatus, parseStatusConfig, type StatusDef } from "@/lib/status";

/**
 * Writing to BGG goes through geekplay.php, the site's own AJAX endpoint —
 * the XML API is read-only. It needs the session cookies from login/api/v1;
 * without them Cloudflare answers with a challenge instead of the app.
 */
const GEEKPLAY_URL = "https://boardgamegeek.com/geekplay.php";

export interface BggPlayPlayer {
  name: string;
  username?: string | null;
  score?: string | null;
  win?: boolean;
  color?: string | null;
  new?: boolean;
  rating?: number;
  startposition?: string | null;
  team?: string | null;
}

export interface BggPlayInput {
  bggGameId: number;
  date: string;            // YYYY-MM-DD
  quantity?: number;
  duration?: number | null;
  location?: string | null;
  notes?: string | null;
  incomplete?: boolean;
  players?: BggPlayPlayer[];
  /** Set to update an existing play instead of creating one. */
  bggPlayId?: number | null;
}

export class BggWriteError extends Error {}

/** Thrown when there is no password saved — the caller decides whether that's fatal. */
export class BggNotConfiguredError extends BggWriteError {}

/** Thrown when the BGG round-trip runs past its budget — the local write already stands. */
export class BggTimeoutError extends BggWriteError {}

/**
 * Normalises a failed BGG push into the `bgg` field the routes return. The local
 * write already committed, so a timeout is "pending" (sync will reconcile) and a
 * missing-credentials case is NOT an error — it's simply a local-only save.
 */
export function bggPushResult(err: unknown): { pushed: false; pending?: boolean; error?: string } {
  if (err instanceof BggTimeoutError) return { pushed: false, pending: true };
  if (err instanceof BggNotConfiguredError) return { pushed: false };
  return { pushed: false, error: err instanceof BggWriteError ? err.message : "Errore BGG" };
}

/**
 * Bounds a BGG operation so a slow phone connection can never hold a save open.
 * The local DB write has already committed by the time this runs, so on timeout
 * we abandon the push and let the next sync reconcile — the user's save is safe
 * either way. Default budget leaves comfortable room under the 60s function cap.
 */
export async function withBggTimeout<T>(op: Promise<T>, ms = 12000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BggTimeoutError("Timeout BGG")), ms);
  });
  try {
    return await Promise.race([op, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

async function credentials(): Promise<{ username: string; cookie: string }> {
  const settings = await prisma.settings.findUnique({ where: { id: 1 } });
  const username = settings?.bggUsername?.trim() ?? "";

  // Preferred: a session cookie pasted from a logged-in browser. BGG's login
  // endpoints are Cloudflare-challenged (no server-to-server login), but the
  // write endpoints accept this cookie directly.
  const stored = settings?.bggCookie?.trim();
  if (stored) return { username, cookie: stored };

  const password = settings?.bggPassword?.trim();
  if (!username || !password)
    throw new BggNotConfiguredError("Credenziali BGG non configurate: salvato solo in locale.");

  try {
    return { username, cookie: await bggLogin(username, password) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Login BGG fallito";
    // BGG's login endpoints sit behind a Cloudflare challenge: a 403 here is NOT
    // a credentials problem, so don't send the user chasing username/password.
    if (msg.includes("(403)"))
      throw new BggWriteError(
        "Login BGG bloccato da Cloudflare. Incolla il cookie di sessione in Impostazioni → BoardGameGeek per pubblicare su BGG."
      );
    throw new BggWriteError(msg);
  }
}

async function sessionCookie(): Promise<string> {
  return (await credentials()).cookie;
}

/**
 * Cloudflare's own wall (managed challenge "Just a moment…" or block page
 * "Attention Required!"), told apart from BGG itself answering in HTML. geekplay
 * reports some errors as an HTML messagebox ("Play does not exist."): reading
 * every HTML body as Cloudflare turned those real answers into a false alarm.
 */
function isCloudflareWall(res: Response, text: string): boolean {
  return !!res.headers.get("cf-mitigated")
    || /<title>[^<]*(Just a moment|Attention Required)/i.test(text)
    || text.includes("challenges.cloudflare.com");
}

/** Body of a BGG write response; a Cloudflare wall instead of the API is an error. */
async function readBgg(res: Response): Promise<string> {
  const text = await res.text();
  if (isCloudflareWall(res, text))
    throw new BggWriteError("BGG ha risposto con una verifica del browser invece che con l'API.");
  return text;
}

type GeekplayReply = { error?: string; playid?: string | number; success?: boolean };

/**
 * geekplay answers in JSON, except that some errors come back as an HTML
 * `messagebox error`. Both become `{ error }`, so callers reason about the
 * message and not about the format it arrived in.
 */
function parseGeekplay(text: string): GeekplayReply {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") return parsed as GeekplayReply;
  } catch { /* not JSON: maybe a messagebox */ }
  const box = text.match(/class=['"]messagebox error['"][^>]*>([\s\S]*?)<\/div>/i)?.[1];
  if (box) return { error: box.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() };
  throw new BggWriteError("Risposta di BGG non leggibile.");
}

async function geekplay(cookie: string, body: Record<string, unknown>): Promise<GeekplayReply> {
  const res = await fetch(GEEKPLAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
      Cookie: cookie,
    },
    body: JSON.stringify(body),
  });

  const text = await readBgg(res);
  if (!res.ok) throw new BggWriteError(`BGG ha risposto ${res.status}`);
  return parseGeekplay(text);
}

/**
 * Creates or updates a play on BGG. Returns the play id BGG assigns, which is
 * what we store as Play.bggPlayId so the next sync recognises it as the same
 * play instead of duplicating it.
 */
export async function savePlayToBgg(input: BggPlayInput): Promise<number> {
  const cookie = await sessionCookie();

  const parsed = await geekplay(cookie, {
    ajax: 1,
    action: "save",
    version: 2,
    objecttype: "thing",
    objectid: input.bggGameId,
    ...(input.bggPlayId ? { playid: input.bggPlayId } : {}),
    playdate:  input.date,
    dateinput: input.date,
    length:    input.duration ?? 0,
    location:  input.location ?? "",
    quantity:  input.quantity ?? 1,
    incomplete: input.incomplete ? 1 : 0,
    // An incomplete play has no winners (lib/winner): without this BGG would
    // book it as a loss for every player in its win stats.
    nowinstats: input.incomplete ? 1 : 0,
    comments:  input.notes ?? "",
    players: (input.players ?? []).map(p => ({
      username:      p.username ?? "",
      name:          p.name,
      score:         p.score ?? "",
      win:           p.win ? 1 : 0,
      new:           p.new ? 1 : 0,
      rating:        p.rating ?? 0,
      color:         p.color ?? "",
      startposition: p.startposition ?? "",
      team:          p.team ?? "",
    })),
  });

  if (parsed.error) throw new BggWriteError(parsed.error);

  const playid = Number(parsed.playid);
  if (!playid) throw new BggWriteError("BGG non ha restituito un id partita.");
  return playid;
}

// ── Collection status ─────────────────────────────────────────────────────────

/**
 * Collection edits do NOT go through geekcollection.php — that endpoint is
 * behind a Cloudflare challenge even with a valid session. The JSON API is
 * reachable: GET the item, change its flags, PUT it back wrapped in `item`.
 *
 * The one place the resource is spelled, for every verb (create, read, update,
 * delete) and for the health probe. BGG renamed it from `collectionitems` to
 * `collectionitem` (late Nov 2026; the old path 404s on every verb): the path
 * the site's own frontend uses (geekcollection bundle, collectionTools) is the
 * reference when it moves again.
 */
const COLLECTION_ITEM_BASE = "https://boardgamegeek.com/api/collectionitem";
const COLLECTION_ITEM_URL = (collId: number) => `${COLLECTION_ITEM_BASE}/${collId}`;

/** Loads the user-configured status↔BGG mapping (falls back to built-in defaults). */
async function loadStatusConfig(): Promise<StatusDef[]> {
  const s = await prisma.settings.findUnique({ where: { id: 1 }, select: { statusConfig: true } });
  return parseStatusConfig(s?.statusConfig);
}

/** app status key → BGG flags per the configured mapping, or null if unmapped. */
async function bggFlagsForStatus(status: string): Promise<Record<string, boolean> | null> {
  return flagsForStatus(await loadStatusConfig(), status);
}

/** Cheap guard for callers: does this status push to BGG at all? */
export async function statusMapsToBgg(status: string): Promise<boolean> {
  return (await bggFlagsForStatus(status)) !== null;
}

async function collectionItem(cookie: string, collId: number): Promise<Record<string, unknown>> {
  const res = await fetch(COLLECTION_ITEM_URL(collId), { cache: "no-store", headers: { Cookie: cookie } });
  const text = await readBgg(res);
  if (!res.ok) throw new BggWriteError(`BGG ha risposto ${res.status} leggendo la collezione`);

  try {
    const parsed = JSON.parse(text);
    const item = parsed.item ?? parsed;
    if (!item?.collid) throw new Error("no item");
    return item as Record<string, unknown>;
  } catch {
    throw new BggWriteError("Risposta di BGG non leggibile.");
  }
}

async function putCollectionItem(cookie: string, collId: number, item: Record<string, unknown>) {
  const res = await fetch(COLLECTION_ITEM_URL(collId), {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
    body: JSON.stringify({ item }),   // the API only accepts the wrapped form
  });
  await readBgg(res);
  if (!res.ok) throw new BggWriteError(`BGG ha rifiutato la modifica (${res.status})`);
}

/**
 * Pushes a status change to BGG. Only the status flags are touched — rating,
 * comments, price paid and the rest of the entry are echoed back untouched.
 */
export async function updateCollectionStatusOnBgg(collId: number, status: string): Promise<void> {
  const flags = await bggFlagsForStatus(status);
  if (!flags) return;

  const cookie = await sessionCookie();
  const item = await collectionItem(cookie, collId);
  await putCollectionItem(cookie, collId, { ...item, status: flags });
}

interface CollectionLookupItem {
  collid?: string | number;
  user?: { username?: string } | string;
}

/**
 * Result of looking up whether a game is already in the user's BGG collection.
 * "unknown" (lookup failed) is deliberately distinct from "absent" (confirmed
 * not there): creating on "unknown" is exactly what mints duplicate entries.
 */
type CollLookup =
  | { state: "found"; collId: number }
  | { state: "absent" }
  | { state: "unknown" };

/**
 * Without a userid filter this endpoint returns one page of *every* user's
 * entry for the game, so on a popular title ours may not be on it — which would
 * look like "not in your collection". So we require the userid filter: if we
 * can't resolve the user id, or the request fails, the answer is "unknown", not
 * "absent" — the caller must not create in that case.
 */
async function findOwnColl(cookie: string, username: string, bggId: number): Promise<CollLookup> {
  const user = await getBggUser(username);
  if (!user.id) return { state: "unknown" };   // can't scope the query → don't guess

  let res: Response;
  try {
    res = await fetch(
      `https://boardgamegeek.com/api/collections?objecttype=thing&objectid=${bggId}&userid=${user.id}`,
      { cache: "no-store", headers: { Cookie: cookie } }
    );
  } catch {
    return { state: "unknown" };
  }
  if (!res.ok) return { state: "unknown" };

  try {
    const data = await res.json();
    const items: CollectionLookupItem[] = data.items ?? [];
    const mine = items.find(i => {
      const u = typeof i.user === "string" ? i.user : i.user?.username;
      return u?.toLowerCase() === username.toLowerCase();
    });
    if (mine?.collid) return { state: "found", collId: Number(mine.collid) };
    return { state: "absent" };
  } catch {
    return { state: "unknown" };
  }
}

/**
 * Makes sure the game exists in your BGG collection with the given status, and
 * returns its collection id. Looks first so re-running can't create a second
 * entry for the same game; creates only when there genuinely isn't one.
 */
export async function ensureCollectionItemOnBgg(bggId: number, status: string): Promise<number | null> {
  const flags = await bggFlagsForStatus(status);
  if (!flags) return null;

  const { username, cookie } = await credentials();

  const lookup = await findOwnColl(cookie, username, bggId);
  if (lookup.state === "found") {
    const item = await collectionItem(cookie, lookup.collId);
    await putCollectionItem(cookie, lookup.collId, { ...item, status: flags });
    return lookup.collId;
  }
  // Couldn't confirm it's absent — refuse to create, or we'd risk a duplicate.
  // The game is already saved locally; the next sync reconciles the BGG side.
  if (lookup.state === "unknown")
    throw new BggWriteError("Impossibile verificare la collezione BGG; riprovo alla prossima sincronizzazione.");

  const res = await fetch(COLLECTION_ITEM_BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
    // objectid must be a string here; a number is rejected as "Invalid item".
    body: JSON.stringify({ item: { objecttype: "thing", objectid: String(bggId), status: flags } }),
  });
  await readBgg(res);
  if (!res.ok) throw new BggWriteError(`BGG non ha accettato il gioco (${res.status})`);

  // The create response carries no id, so read it back. If the readback can't
  // confirm it, leave the id null — the create already succeeded and the next
  // sync will fill it in — but never treat that as "absent" and re-create.
  const after = await findOwnColl(cookie, username, bggId);
  return after.state === "found" ? after.collId : null;
}

/**
 * Removes the entry from your BGG collection outright. Used when a game is
 * deleted here, so the next sync can't import it straight back. A real DELETE
 * rather than blanking the flags, which would leave a ghost entry behind.
 */
export async function clearCollectionStatusOnBgg(collId: number): Promise<void> {
  const cookie = await sessionCookie();
  const res = await fetch(COLLECTION_ITEM_URL(collId), {
    method: "DELETE",
    headers: { "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
  });
  await readBgg(res);
  if (!res.ok) throw new BggWriteError(`BGG non ha rimosso il gioco (${res.status})`);
}

export async function deletePlayFromBgg(bggPlayId: number): Promise<void> {
  const cookie = await sessionCookie();
  const parsed = await geekplay(cookie, { ajax: 1, action: "delete", playid: bggPlayId, finalize: 1 });

  // Already gone (deleted on the site, or a retry after a half-completed delete)
  // is success, not a failure — the goal state is "not on BGG", and it's there.
  // BGG says so in an HTML messagebox ("Play does not exist."), see parseGeekplay.
  if (parsed.error && /not\s*found|does\s*not\s*exist|invalid/i.test(parsed.error)) return;
  if (parsed.error) throw new BggWriteError(parsed.error);
  if (parsed.success !== true) throw new BggWriteError("BGG non ha confermato l'eliminazione.");
}

// ── Write-path health ─────────────────────────────────────────────────────────

/** null = writes work; otherwise what's wrong, worded for the user. */
export type BggWriteProblem = string | null;

type ProbeOutcome = "ok" | "session" | "moved" | { other: string };

/**
 * Can we write to BGG at all? Reads pass on the API key alone, so without this
 * a dead session — or an endpoint BGG renamed under us — leaves the sync green
 * while every write fails, and the user finds out weeks later. Each write
 * endpoint gets a request that cannot create anything (a play with no
 * objectid, a collection item with no objectid); the answer separates the
 * cases: validation error = alive and logged in, "must login"/401/403 = session
 * dead, 404 = endpoint moved.
 */
export async function bggWriteHealth(cookie: string): Promise<BggWriteProblem> {
  const send = (url: string, body: unknown) => withBggTimeout(
    fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
      body: JSON.stringify(body),
    }),
    8000,
  );

  const probes: { name: string; run: () => Promise<ProbeOutcome> }[] = [
    {
      name: "partite (geekplay)",
      run: async () => {
        const res = await send(GEEKPLAY_URL, { ajax: 1, action: "save", version: 2, objecttype: "thing" });
        const text = await readBgg(res);
        if (res.status === 404) return "moved";
        if (!res.ok) return { other: `risposta ${res.status}` };
        return /must login/i.test(parseGeekplay(text).error ?? "") ? "session" : "ok";
      },
    },
    {
      name: "collezione (collectionitem)",
      run: async () => {
        const res = await send(COLLECTION_ITEM_BASE, { item: { objecttype: "thing" } });
        await readBgg(res);
        if (res.status === 400) return "ok";
        if (res.status === 401 || res.status === 403) return "session";
        if (res.status === 404) return "moved";
        return { other: `risposta ${res.status}` };
      },
    },
  ];

  const outcomes = await Promise.all(probes.map(async p => {
    try {
      return { name: p.name, outcome: await p.run() };
    } catch (err) {
      const why = err instanceof BggTimeoutError ? "BGG non ha risposto in tempo"
        : err instanceof BggWriteError ? err.message : "BGG non raggiungibile";
      return { name: p.name, outcome: { other: why } as ProbeOutcome };
    }
  }));

  // A dead session explains every failure at once: say that and nothing else.
  if (outcomes.some(o => o.outcome === "session"))
    return "Sessione BGG scaduta: le scritture su BGG non funzionano, rinnova il cookie.";
  const moved = outcomes.filter(o => o.outcome === "moved").map(o => o.name);
  if (moved.length)
    return `BGG ha spostato l'API di ${moved.join(" e ")} (404): quelle scritture non arrivano su BGG finché l'app non si aggiorna.`;
  const other = outcomes.filter(o => typeof o.outcome === "object");
  if (other.length)
    return `Scritture BGG non verificabili (${other.map(o => `${o.name}: ${(o.outcome as { other: string }).other}`).join("; ")}).`;
  return null;
}

/**
 * Porta su BGG lo stato locale di un gioco appena cambiato. BGG è autorevole
 * sullo stato: senza questa spinta la sincronizzazione successiva annullerebbe
 * la modifica. Se il gioco non è mai arrivato su BGG lo crea lì (e salva il
 * bggCollId); altrimenti aggiorna i flag solo se lo stato è davvero cambiato.
 * Un errore BGG non fa fallire il salvataggio locale: la sync riconcilia.
 * Estratta dal PUT di /api/games/[id] per riusarla tale e quale altrove.
 */
export async function syncGameStatusToBgg(
  game: { id: number; bggId: number | null; bggCollId: number | null; status: string },
  beforeStatus: string,
): Promise<{ pushed: boolean; pending?: boolean; error?: string }> {
  let bgg: { pushed: boolean; pending?: boolean; error?: string } = { pushed: false };
  if (!game.bggId || !(await statusMapsToBgg(game.status))) return bgg;
  try {
    if (!game.bggCollId) {
      // Never made it to BGG (added before this existed, or the push failed).
      const collId = await withBggTimeout(ensureCollectionItemOnBgg(game.bggId, game.status));
      if (collId) {
        await prisma.game.update({ where: { id: game.id }, data: { bggCollId: collId } });
        bgg = { pushed: true };
      }
    } else if (beforeStatus !== game.status) {
      await withBggTimeout(updateCollectionStatusOnBgg(game.bggCollId, game.status));
      bgg = { pushed: true };
    }
  } catch (err) {
    // Local update already committed; a slow BGG push is reconciled by sync.
    bgg = bggPushResult(err);
  }
  return bgg;
}
