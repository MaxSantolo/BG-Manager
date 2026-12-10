import Link from "next/link";
import PageHeader from "@/components/PageHeader";

export const metadata = { title: "Registro bustine" };

export default function SleevesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <PageHeader page="/sleeves" title="Registro bustine"
        actions={<Link href="/sleeves/new" className="btn-primary">Aggiungi bustina</Link>} />
      {children}
    </div>
  );
}
