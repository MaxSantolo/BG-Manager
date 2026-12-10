import DecideTool from "./DecideTool";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default function DecidePage() {
  return (
    <div className="space-y-6">
      <PageHeader page="/decide" title="Cosa giochiamo?"
        subtitle={<>Filtra la collezione per giocatori, peso e durata — poi lascia decidere al dado.</>} />
      <DecideTool />
    </div>
  );
}
