import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isUniqueViolation, isNotFound } from "@/lib/dupCheck";
import { checkBggLink } from "@/lib/bggLink";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const game = await prisma.wishlistGame.findUnique({ where: { id: parseInt(id) } });
  if (!game) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(game);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();

  // A new BGG link goes through the one gate (lib/bggLink): free across
  // collection and wishlist, of a linkable type. The unchanged link is not
  // re-checked, so an ordinary edit doesn't depend on BGG being up.
  const before = await prisma.wishlistGame.findUnique({ where: { id: parseInt(id) }, select: { bggId: true } });
  const link = await checkBggLink(body.bggId, { current: before?.bggId ?? null, ignore: { wishlistId: parseInt(id) } });
  if (!link.ok) return NextResponse.json(link.body, { status: link.status });

  let game;
  try {
    game = await prisma.wishlistGame.update({
    where: { id: parseInt(id) },
    data: {
      bggId: link.bggId,
      name: body.name,
      type: body.type,
      valueRange: body.valueRange ?? null,
      desirability: body.desirability ? parseInt(body.desirability) : 3,
      status: body.status ?? null,
      insert: body.insert,
      thumbnail: body.thumbnail ?? null,
      image: body.image ?? null,
      description: body.description ?? null,
      designers: body.designers ?? "[]",
      mechanics: body.mechanics ?? "[]",
      bggRating: body.bggRating != null ? parseFloat(body.bggRating) : null,
      bggWeight: body.bggWeight != null ? parseFloat(body.bggWeight) : null,
      minPlayers: body.minPlayers != null ? parseInt(body.minPlayers) : null,
      maxPlayers: body.maxPlayers != null ? parseInt(body.maxPlayers) : null,
      playTime: body.playTime != null ? parseInt(body.playTime) : null,
      yearPublished: body.yearPublished != null ? parseInt(body.yearPublished) : null,
      notes: body.notes ?? null,
    },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return NextResponse.json({ error: "duplicate" }, { status: 409 });
    if (isNotFound(err)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    throw err;
  }
  return NextResponse.json(game);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    await prisma.wishlistGame.delete({ where: { id: parseInt(id) } });
  } catch (err) {
    if (isNotFound(err)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    throw err;
  }
  return NextResponse.json({ ok: true });
}
