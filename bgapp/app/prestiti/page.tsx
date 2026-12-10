import { prisma } from "@/lib/prisma";
import AllLoans from "./AllLoans";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default async function LoansPage() {
  const loans = await prisma.loan.findMany({
    include: { game: { select: { id: true, name: true, thumbnail: true } } },
    orderBy: { loanDate: "desc" },
  });

  const serialised = loans.map((l) => ({
    id: l.id,
    borrower: l.borrower,
    loanDate: l.loanDate.toISOString(),
    returnDate: l.returnDate ? l.returnDate.toISOString() : null,
    returned: l.returned,
    notes: l.notes,
    game: l.game,
  }));

  return (
    <div className="space-y-4">
      <PageHeader page="/prestiti" />
      <AllLoans initialLoans={serialised} />
    </div>
  );
}
