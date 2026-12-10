import GameForm from "@/components/GameForm";
import PageHeader from "@/components/PageHeader";

export default function NewGamePage() {
  return (
    <div className="space-y-4">
      <PageHeader back="/collection" title="Nuovo gioco" />
      <GameForm mode="collection" />
    </div>
  );
}
