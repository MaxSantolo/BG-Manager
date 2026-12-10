import { prisma } from "@/lib/prisma";
import SoldList from "./SoldList";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

/** I giochi venduti: fuori dalla Collezione e dal totale, qui con i loro conti. */
export default async function SoldPage() {
  const games = await prisma.game.findMany({
    where: { status: "Venduto" },
    select: { id: true, name: true, thumbnail: true, type: true, cost: true, salePrice: true, saleDate: true },
    orderBy: [{ saleDate: { sort: "desc", nulls: "last" } }, { name: "asc" }],
  });

  return (
    <div className="space-y-4">
      <PageHeader page="/venduti" subtitle={<>
          I giochi che hai venduto. Non compaiono in Collezione e non contano nel totale dei giochi.
        </>} />
      <SoldList games={games.map((g) => ({ ...g, saleDate: g.saleDate ? g.saleDate.toISOString() : null }))} />
    </div>
  );
}
