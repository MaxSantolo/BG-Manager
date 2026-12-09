import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pushPlay } from "@/lib/bggOutbox";
import { registerPlace } from "@/lib/registry";
import { noWinnersIfIncomplete } from "@/lib/winner";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const page  = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, parseInt(searchParams.get("limit") ?? "50"));
  const gameId = searchParams.get("gameId");

  const where = gameId ? { gameId: parseInt(gameId) } : undefined;

  const [plays, total] = await Promise.all([
    prisma.play.findMany({
      where,
      orderBy: { date: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.play.count({ where }),
  ]);

  return NextResponse.json({ plays, total, page, limit });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { bggPlayId, date, quantity, duration, location, notes, gameName, bggGameId, gameId } = body;
  const incomplete = body.incomplete === true;
  const players = noWinnersIfIncomplete(body.players, incomplete);

  // Local write first: a BGG outage must never lose what was just typed.
  const play = await prisma.play.create({
    data: {
      bggPlayId:  bggPlayId ?? null,
      date:       new Date(date),
      quantity:   quantity ?? 1,
      duration:   duration ?? null,
      location:   location ?? null,
      notes:      notes ?? null,
      incomplete,
      gameName,
      bggGameId:  bggGameId ?? null,
      gameId:     gameId ?? null,
      players:    players?.length ? JSON.stringify(players) : null,
      // Queued for BGG in the same write (lib/bggOutbox): delivered below or,
      // failing that, by the next sync, which never overwrites it meanwhile.
      bggPendingAt: bggGameId && !bggPlayId ? new Date() : null,
    },
  });

  // A location typed here becomes a reusable place next time.
  await registerPlace(location);

  if (!play.bggPendingAt) return NextResponse.json({ ...play, bgg: { pushed: false } }, { status: 201 });

  // The play is saved whatever BGG answers; the reply carries the id BGG gave.
  const bgg = await pushPlay(play.id);
  const current = await prisma.play.findUnique({ where: { id: play.id } });
  return NextResponse.json({ ...(current ?? play), bgg }, { status: 201 });
}
