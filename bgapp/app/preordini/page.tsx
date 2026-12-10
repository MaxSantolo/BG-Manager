import { prisma } from "@/lib/prisma";
import PreordersList from "./PreordersList";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

/** I preordini: fuori dalla Collezione finché non arrivano. */
export default async function PreordersPage() {
  const [games, sources] = await Promise.all([
    prisma.game.findMany({
      where: { status: "Preordinato" },
      select: {
        id: true, name: true, thumbnail: true, cost: true,
        preorderSourceId: true, preorderPaid: true, preorderEta: true,
      },
      orderBy: [{ preorderEta: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    }),
    prisma.preorderSource.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader page="/preordini" subtitle={<>
          Giochi ordinati ma non ancora in casa. Quando arrivano, segnali &laquo;Arrivato&raquo;: passano in Collezione.
        </>} />
      <PreordersList
        initialGames={games.map((g) => ({ ...g, preorderEta: g.preorderEta ? g.preorderEta.toISOString() : null }))}
        initialSources={sources}
      />
    </div>
  );
}
