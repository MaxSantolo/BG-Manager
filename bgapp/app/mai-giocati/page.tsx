import { findNeverPlayed } from "@/lib/neverPlayed";
import NeverPlayedList from "./NeverPlayedList";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default async function NeverPlayedPage() {
  const games = await findNeverPlayed();

  return (
    <div className="space-y-4">
      <PageHeader page="/mai-giocati" subtitle={<>
          Giochi in casa senza nessuna partita registrata, espansioni escluse. Se uno
          l&apos;hai giocato prima di tenere il registro, segnalo: sparisce da qui e resta
          segnato sulla scheda.
        </>} />
      <NeverPlayedList
        initialGames={games.map(g => ({
          id: g.id,
          name: g.name,
          thumbnail: g.thumbnail,
          image: g.image,
          status: g.status,
          type: g.type,
          location: g.location ? g.location.name : null,
        }))}
      />
    </div>
  );
}
