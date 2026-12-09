import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BggSyncError, bggSession, syncCollection, syncPlays } from "@/lib/bggSync";
import { rebuildPlaces, rebuildPlayers } from "@/lib/registry";
import { bggWriteHealth, type BggWriteProblem } from "@/lib/bggWrite";

export const maxDuration = 60;

/** Don't hit BGG again if we already synced this recently (manual sync can force). */
const COOLDOWN_MINUTES = 10;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const force = body?.force === true;

  const settings = await prisma.settings.findUnique({ where: { id: 1 } });

  // Reads only need the API key + username; the password is optional and just
  // adds a session cookie when it happens to be saved.
  if (!settings?.bggUsername?.trim())
    return NextResponse.json({ skipped: "no-credentials" });

  if (!force && !settings.autoSyncOnStart)
    return NextResponse.json({ skipped: "disabled" });

  if (!force && settings.lastSyncAt) {
    const ageMinutes = (Date.now() - settings.lastSyncAt.getTime()) / 60_000;
    if (ageMinutes < COOLDOWN_MINUTES)
      return NextResponse.json({ skipped: "cooldown", lastSyncAt: settings.lastSyncAt });
  }

  const username = settings.bggUsername.trim();

  try {
    // The session cookie is only needed for WRITES; reads work with the API key
    // alone. BGG's login/api/v1 is currently behind a Cloudflare challenge that
    // rejects server-to-server calls, so a failed login must NOT abort the whole
    // sync — fall back to key-only reads instead of losing the import too.
    let cookie: string | undefined;
    // Reads succeed with the API key alone, so a broken write path (expired
    // cookie, endpoint BGG moved, failed login) would otherwise leave the sync
    // looking healthy while every write fails. Every caller shows this as is.
    let writeProblem: BggWriteProblem = null;
    if (settings.bggCookie?.trim()) {
      // A pasted browser cookie is the working write path (login is Cloudflare-blocked).
      cookie = settings.bggCookie.trim();
      writeProblem = await bggWriteHealth(cookie);
    } else if (settings.bggPassword?.trim()) {
      try {
        cookie = await bggSession(username, settings.bggPassword);
      } catch {
        writeProblem = "Login BGG non riuscito: scritture su BGG non disponibili al momento.";
      }
    }
    const collection = await syncCollection(username, cookie);
    const plays      = await syncPlays(username, cookie);

    // Keep the pickers current with whatever the sync just pulled in, but only
    // when something actually changed — a no-op sync shouldn't pay for this.
    if (plays.imported > 0) {
      await rebuildPlaces();
      await rebuildPlayers();
    }

    const updated = await prisma.settings.update({
      where: { id: 1 },
      data:  { lastSyncAt: new Date() },
    });

    return NextResponse.json({
      games:      collection,
      plays,
      lastSyncAt: updated.lastSyncAt,
      writeProblem,
    });
  } catch (err: unknown) {
    if (err instanceof BggSyncError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Errore durante la sincronizzazione" },
      { status: 500 }
    );
  }
}
