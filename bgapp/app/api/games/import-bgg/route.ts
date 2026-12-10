import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BggSyncError, bggSession, syncCollection } from "@/lib/bggSync";

export const maxDuration = 60;

/**
 * Manual import from BGG: the collection sync, without pushes.
 *
 * Cancellable. "Annulla" (or leaving the page) aborts the request; the sync
 * sees `req.signal` and stops before the next row. On Vercel this is the one
 * route with `supportsCancellation` (vercel.json): the platform also
 * terminates it when the client goes away, wherever it is. Safe only because
 * every write here is a single statement and nothing is pushed to BGG; a
 * route that pushes (a row lock held across a BGG call) must not get the flag.
 */
export async function POST(req: NextRequest) {
  const { username, password } = await req.json();
  if (!username?.trim())
    return NextResponse.json({ error: "Username richiesto" }, { status: 400 });

  try {
    const user   = username.trim();
    // Persist the username like the plays import does, otherwise a collection-only
    // import leaves AutoSync (which needs it) doing nothing.
    await prisma.settings.upsert({
      where: { id: 1 }, update: { bggUsername: user }, create: { id: 1, bggUsername: user },
    });
    // Reads work with the API key alone; the cookie is only for writes. A blocked
    // BGG login (Cloudflare) must not abort the read import — fall back to no cookie.
    let cookie: string | undefined;
    if (password?.trim()) {
      try { cookie = await bggSession(user, password); } catch { cookie = undefined; }
    }
    const result = await syncCollection(user, cookie, undefined, req.signal);
    return NextResponse.json(result);
  } catch (err: unknown) {
    if (req.signal.aborted) {
      // Nobody is listening any more; the log is for whoever wonders why it stopped.
      console.warn("[import-bgg] annullato dal client: restano le righe già scritte, la prossima sync completa il resto");
      return new Response(null, { status: 499 });
    }
    if (err instanceof BggSyncError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
