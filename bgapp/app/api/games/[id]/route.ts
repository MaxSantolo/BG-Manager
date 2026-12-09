import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaTx } from "@/lib/prismaTx";
import { isUniqueViolation, isNotFound } from "@/lib/dupCheck";
import { checkBggLink } from "@/lib/bggLink";
import { asWinMode } from "@/lib/winner";
import { preorderFromBody } from "@/lib/preorderFields";
import { parseDayInput } from "@/lib/dates";
import { expansionOfFromBody, checkExpansionOf } from "@/lib/expansion";
import { clearCollectionStatusOnBgg, BggWriteError } from "@/lib/bggWrite";
import { pushGame } from "@/lib/bggOutbox";

export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const game = await prisma.game.findUnique({
    where: { id: parseInt(id) },
    include: { gameSleeves: { include: { sleeve: true } } },
  });
  if (!game) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(game);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const gameIdNum = parseInt(id);
  const body = await request.json();

  // Sleeve magazine validation: compute deltas vs current GameSleeve and validate.
  // Deltas are collected here (reads only) and applied inside the transaction below.
  const sleeveDeltas: { id: number; delta: number }[] = [];
  if (Array.isArray(body.sleeves)) {
    const current = await prisma.gameSleeve.findMany({ where: { gameId: gameIdNum } });
    const oldBy: Record<number, number> = {};
    for (const c of current) oldBy[c.sleeveId] = (oldBy[c.sleeveId] ?? 0) + c.qty;

    const newBy: Record<number, number> = {};
    for (const s of body.sleeves) {
      const sid = Number(s.sleeveId);
      const q   = Number(s.qty ?? 0);
      if (!sid || q <= 0) continue;
      newBy[sid] = (newBy[sid] ?? 0) + q;
    }

    const allIds = Array.from(new Set([...Object.keys(oldBy), ...Object.keys(newBy)].map(Number)));
    const needsCheck = allIds.filter(sid => (newBy[sid] ?? 0) > (oldBy[sid] ?? 0));
    if (needsCheck.length > 0) {
      const stocks = await prisma.sleeve.findMany({ where: { id: { in: needsCheck } } });
      const insufficient = stocks
        .map(s => ({ s, delta: (newBy[s.id] ?? 0) - (oldBy[s.id] ?? 0) }))
        .filter(({ s, delta }) => delta > s.quantity)
        .map(({ s, delta }) => ({ sleeveId: s.id, size: s.size, label: s.label, requested: delta, available: s.quantity }));
      if (insufficient.length > 0) {
        return NextResponse.json({ error: "Magazzino bustine insufficiente", insufficient }, { status: 409 });
      }
    }

    // Collect deltas (negative = restitution to warehouse); applied in the tx.
    for (const sid of allIds) {
      const delta = (newBy[sid] ?? 0) - (oldBy[sid] ?? 0);
      if (delta !== 0) sleeveDeltas.push({ id: sid, delta });
    }
  }

  const before = await prisma.game.findUnique({
    where: { id: parseInt(id) },
    select: { status: true, bggCollId: true, bggId: true },
  });

  // A new BGG link goes through the one gate (lib/bggLink): free across
  // collection and wishlist, of a linkable type. The unchanged link is not
  // re-checked, so an ordinary edit doesn't depend on BGG being up.
  const link = await checkBggLink(body.bggId, { current: before?.bggId ?? null, ignore: { collectionId: gameIdNum } });
  if (!link.ok) return NextResponse.json(link.body, { status: link.status });

  // Relinking to a different BGG game invalidates the stored collection id —
  // keeping it would push this game's edits onto the previous game's entry.
  const newBggId = link.bggId;
  const relinked = before != null && newBggId !== before.bggId;

  // Un prezzo di vendita significa: venduto. La regola vive qui, non solo nel
  // form, cosi' vale per qualunque canale che scriva salePrice. Solo in avanti:
  // togliere il prezzo NON riporta indietro lo stato (richiederebbe di sapere
  // qual era prima, che non teniamo). Lo stato Venduto raggiunge poi BGG come
  // prevowned attraverso la stessa spinta di una modifica di stato manuale.
  const salePriceNum = body.salePrice != null ? parseFloat(body.salePrice) : null;
  const resolvedStatus =
    salePriceNum != null && salePriceNum > 0 ? "Venduto" : body.status;

  // "Espansione per": undefined = non toccare; null se il tipo non è più
  // Espansione; altrimenti va verificato (non sé stesso, base non-espansione).
  const expansionOfId = expansionOfFromBody(body);
  if (expansionOfId != null) {
    const err = await checkExpansionOf(expansionOfId, gameIdNum);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
  }

  // Date di acquisto e vendita: "AAAA-MM-GG" (giorno a mezzanotte UTC, lib/dates).
  // Un giorno inesistente diventava una Date non valida e Prisma rispondeva 500.
  const purchaseDate = body.purchaseDate ? parseDayInput(String(body.purchaseDate), 1900) : null;
  if (body.purchaseDate && !purchaseDate) return NextResponse.json({ error: "Data di acquisto non valida" }, { status: 400 });
  const saleDateParsed = body.saleDate ? parseDayInput(String(body.saleDate), 1900) : null;
  if (body.saleDate && !saleDateParsed) return NextResponse.json({ error: "Data di vendita non valida" }, { status: 400 });

  // Provenienza, pagato, consegna: il modulo li manda solo per i preordinati;
  // assenti = non toccare.
  const pre = preorderFromBody(body);
  if ("error" in pre) return NextResponse.json({ error: pre.error }, { status: 400 });

  // BGG is authoritative for status: a change it has to receive is queued in
  // the same write (lib/bggOutbox), or the next sync would undo it. Also queued:
  // a new BGG link, and a game that never got its BGG entry.
  const statusChanged = resolvedStatus !== undefined && resolvedStatus !== before?.status;
  const queueForBgg = newBggId != null && (relinked || statusChanged || !before?.bggCollId);

  // Stock deltas + the game update + the association rebuild are one atomic
  // unit, so a mid-sequence failure can't leave stock and associations out of
  // step. Runs on the WS-backed client (the HTTP one can't transact).
  const sleeveRows = Array.isArray(body.sleeves)
    ? (body.sleeves as { sleeveId: number; qty?: number }[])
    : null;

  let game;
  try {
    game = await prismaTx.$transaction(async (tx) => {
    for (const { id: sid, delta } of sleeveDeltas) {
      await tx.sleeve.update({ where: { id: sid }, data: { quantity: { decrement: delta } } });
    }

    const updated = await tx.game.update({
      where: { id: parseInt(id) },
      data: {
        bggId:        newBggId,
        name:         body.name,
        type:         body.type,
        cost:         body.cost != null    ? parseFloat(body.cost) : null,
        salePrice:    salePriceNum,
        status:       resolvedStatus,
        winMode:      body.winMode ?? undefined,
        playedBefore: typeof body.playedBefore === "boolean" ? body.playedBefore : undefined,
        locationId:   "locationId" in body ? (body.locationId != null ? parseInt(body.locationId) : null) : undefined,
        expansionOfId,
        ...pre.data,
        ...(relinked ? { bggCollId: null } : {}),
        ...(queueForBgg ? { bggPendingAt: new Date() } : {}),
        insert:       body.insert,
        purchaseDate,
        // Data di vendita solo sui venduti (stato finale, dopo la regola del
        // prezzo). Senza stato nel corpo il comportamento resta quello di prima.
        saleDate:     resolvedStatus === undefined || resolvedStatus === "Venduto" ? saleDateParsed : null,
        thumbnail:    body.thumbnail      ?? null,
        image:        body.image          ?? null,
        description:  body.description    ?? null,
        designers:    body.designers      ?? "[]",
        mechanics:    body.mechanics      ?? "[]",
        bggRating:    body.bggRating != null ? parseFloat(body.bggRating) : null,
        bggWeight:    body.bggWeight != null ? parseFloat(body.bggWeight) : null,
        minPlayers:   body.minPlayers != null ? parseInt(body.minPlayers) : null,
        maxPlayers:   body.maxPlayers != null ? parseInt(body.maxPlayers) : null,
        playTime:     body.playTime != null ? parseInt(body.playTime) : null,
        yearPublished: body.yearPublished != null ? parseInt(body.yearPublished) : null,
        notes:        body.notes          ?? null,
      },
    });

    if (sleeveRows) {
      await tx.gameSleeve.deleteMany({ where: { gameId: updated.id } });
      for (const s of sleeveRows) {
        await tx.gameSleeve.create({ data: { gameId: updated.id, sleeveId: s.sleeveId, qty: s.qty ?? 1 } });
      }
    }
    return updated;
    });
  } catch (err) {
    if (isUniqueViolation(err)) return NextResponse.json({ error: "duplicate" }, { status: 409 });
    throw err;
  }

  // Also retries a change still pending from an earlier save.
  const bgg = game.bggPendingAt ? await pushGame(game.id) : { pushed: false };

  // Restituisci anche le bustine associate (lette dopo la spinta: bggCollId aggiornato)
  const gameWithSleeves = await prisma.game.findUnique({
    where: { id: game.id },
    include: { gameSleeves: { include: { sleeve: true } } },
  });

  return NextResponse.json({ ...gameWithSleeves, bgg });
}

/**
 * Lightweight partial update for the winner rule only — used when the play modal
 * changes "Modalità vittoria" so the choice sticks on the game. winMode is a
 * LOCAL concept (BGG has no such field); it only decides which players get
 * win=1 on a play, and that flag already round-trips to BGG unchanged.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  // Only the small, self-contained fields the UI flips from outside the full
  // form: the winner rule (play modal), the never-played / position fields
  // (games list, "mai giocati" page) and the pre-order fields (Preordini page).
  // Anything omitted is left untouched.
  const data: {
    winMode?: string; playedBefore?: boolean; locationId?: number | null;
    preorderSourceId?: number | null; preorderPaid?: boolean; preorderEta?: Date | null;
  } = {};
  if (typeof body?.winMode === "string") data.winMode = asWinMode(body.winMode);
  if (typeof body?.playedBefore === "boolean") data.playedBefore = body.playedBefore;
  if ("locationId" in body)
    data.locationId = body.locationId == null ? null : parseInt(body.locationId);
  const pre = preorderFromBody(body);
  if ("error" in pre) return NextResponse.json({ error: pre.error }, { status: 400 });
  Object.assign(data, pre.data);

  if (Object.keys(data).length === 0)
    return NextResponse.json({ error: "nessun campo aggiornabile nel corpo" }, { status: 400 });

  try {
    const game = await prisma.game.update({
      where: { id: parseInt(id) },
      data,
      select: {
        winMode: true, playedBefore: true, locationId: true,
        preorderSourceId: true, preorderPaid: true, preorderEta: true,
      },
    });
    return NextResponse.json(game);
  } catch (err) {
    if (isNotFound(err)) return NextResponse.json({ error: "Gioco non trovato" }, { status: 404 });
    throw err;
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const gameId = parseInt(id);

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { bggCollId: true },
  });
  if (!game) return NextResponse.json({ error: "Gioco non trovato" }, { status: 404 });

  // Clear it on BGG first. Deleting only here would let the next sync import
  // it straight back, which reads as the delete silently failing.
  if (game.bggCollId) {
    try {
      await clearCollectionStatusOnBgg(game.bggCollId);
    } catch (err) {
      return NextResponse.json(
        {
          error: err instanceof BggWriteError ? err.message : "Errore BGG",
          hint:  "Il gioco è ancora nella collezione BGG: eliminandolo solo qui verrebbe re-importato alla prossima sincronizzazione.",
        },
        { status: 409 }
      );
    }
  }

  await prismaTx.$transaction(async (tx) => {
    await tx.gameSleeve.deleteMany({ where: { gameId } });
    await tx.game.delete({ where: { id: gameId } });
  });
  return NextResponse.json({ ok: true, bgg: { cleared: !!game.bggCollId } });
}
