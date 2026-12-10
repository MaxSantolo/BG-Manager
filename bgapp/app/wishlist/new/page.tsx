import GameForm from "@/components/GameForm";
import PageHeader from "@/components/PageHeader";

export default function NewWishlistPage() {
  return (
    <div className="space-y-4">
      <PageHeader back="/wishlist" title="Aggiungi alla wishlist" />
      <GameForm mode="wishlist" />
    </div>
  );
}
