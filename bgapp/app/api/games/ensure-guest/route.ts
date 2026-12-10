import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isUniqueViolation } from "@/lib/dupCheck";
import { parseBggId, verifyBggType } from "@/lib/bggLink";
import { gameTypeFromBgg, type GameType } from "@/lib/types";

// Finds or creates a game by bggId with status "GiocatoEsterno".
// If the game already exists in any status, returns it as-is.
export async function POST(req: NextRequest) {
  const { bggId: rawBggId, name, thumbnail, image, bggRating, bggWeight,
          minPlayers, maxPlayers, playTime, yearPublished } = await req.json();

  if (!name?.trim()) return NextResponse.json({ error: "Nome richiesto" }, { status: 400 });
  const parsed = parseBggId(rawBggId);
  if (!parsed.ok) return NextResponse.json(parsed.body, { status: parsed.status });
  const bggId = parsed.bggId;

  // If bggId provided, reuse an existing collection row; otherwise honour the
  // one-row-per-bggId invariant by clearing any wishlist entry first (logging an
  // external play of a wishlisted game promotes it out of the wishlist — leaving
  // both would be the cross-table duplicate dupCheck forbids).
  // Find-or-create, so an id already here is reused, not a conflict; a new one
  // must be of a linkable type, the same rule as every write (lib/bggLink),
  // and takes BGG's type. A manual guest (no bggId) is a base game.
  let type: GameType = "Base";
  if (bggId) {
    const existing = await prisma.game.findFirst({ where: { bggId } });
    if (existing) return NextResponse.json({ id: existing.id, status: existing.status });
    const verified = await verifyBggType(bggId);
    if (!verified.ok) return NextResponse.json(verified.body, { status: verified.status });
    type = gameTypeFromBgg(verified.bggType);
    await prisma.wishlistGame.deleteMany({ where: { bggId } });
  }

  let game;
  try {
    game = await prisma.game.create({
    data: {
      bggId:        bggId ?? null,
      name:         name.trim(),
      type,
      status:       "GiocatoEsterno",
      thumbnail:    thumbnail ?? null,
      image:        image ?? null,
      bggRating:    bggRating ?? null,
      bggWeight:    bggWeight ?? null,
      minPlayers:   minPlayers ?? null,
      maxPlayers:   maxPlayers ?? null,
      playTime:     playTime ?? null,
      yearPublished: yearPublished ?? null,
      designers:    "[]",
      mechanics:    "[]",
    },
    });
  } catch (err) {
    // Raced against a concurrent create of the same bggId — reuse the winner.
    if (isUniqueViolation(err) && bggId) {
      const existing = await prisma.game.findFirst({ where: { bggId } });
      if (existing) return NextResponse.json({ id: existing.id, status: existing.status });
    }
    throw err;
  }

  return NextResponse.json({ id: game.id, status: game.status }, { status: 201 });
}
