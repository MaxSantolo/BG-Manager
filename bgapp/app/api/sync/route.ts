import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BggSyncError, bggSession, syncCollection, syncPlays } from "@/lib/bggSync";
import { rebuildPlaces, rebuildPlayers } from "@/lib/registry";
import { bggWriteHealth, type BggWriteProblem } from "@/lib/bggWrite";
import { PushBudget, countPending } from "@/lib/bggOutbox";

export const maxDuration = 60;

/** Don't hit BGG again if we already synced this recently (manual sync can force). */
const COOLDOWN_MINUTES = 10;

/**
 * Time the outbox may take for its pushes, shared by games and plays: the
 * downloads and the reconcile have to fit in maxDuration too. What doesn't
 * fit stays pending for the next sync.
 */
const PUSH_BUDGET_MS = 20_000;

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
    // looking healthy while every write fails. Every caller shows this as is,
    // so it also carries what keeps writes from landing as meant: duplicate
    // BGG entries (only one gets the writes) and changes still pending.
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
    // Pending local changes go to BGG only when writes are known to work;
    // otherwise they wait, and the reconcile still leaves them alone.
    const push = cookie && !writeProblem ? PushBudget.of(PUSH_BUDGET_MS) : undefined;
    const collection = await syncCollection(username, cookie, push);
    const plays      = await syncPlays(username, cookie, push);

    if (collection.duplicates.length) {
      const names = collection.duplicates.map(d => `${d.name} (${d.entries})`).join(", ");
      const dup = `Su BGG ci sono voci doppie per: ${names}. L'app ne segue una sola: togli le altre dalla collezione BGG.`;
      writeProblem = writeProblem ? `${writeProblem} ${dup}` : dup;
    }

    const pending = await countPending();
    if (pending > 0) {
      const waiting = `${pending === 1 ? "1 modifica" : `${pending} modifiche`} in attesa di BGG: riprovo alla prossima sincronizzazione.`;
      writeProblem = writeProblem ? `${writeProblem} ${waiting}` : waiting;
    }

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
