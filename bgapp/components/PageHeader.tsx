import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PAGES, type PageHref } from "@/lib/pages";

/**
 * Testata unica delle pagine, a due livelli:
 * - sezione (`page`): icona e nome della voce di menu (lib/pages), titolo
 *   grande, sottotitolo, azioni a destra;
 * - sottopagina (`back`): freccia indietro al posto dell'icona, titolo più
 *   piccolo (spesso è il nome di un gioco, lungo), righe extra come children.
 * Prima ogni pagina se la scriveva: 12 titoli grandi e 7 piccoli, metà con
 * l'icona e metà senza, colori del sottotitolo diversi.
 */
export default function PageHeader({ page, back, title, subtitle, actions, children }: {
  page?: PageHref;
  back?: string;
  /** Predefinito: il nome della voce di menu. */
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const def = page ? PAGES[page] : undefined;
  const Icon = def?.icon;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {back ? (
          <Link href={back} className="btn-ghost p-1.5 mt-0.5 flex-shrink-0" aria-label="Indietro">
            <ChevronLeft size={18} />
          </Link>
        ) : Icon && (
          <span className="flex-shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-text)",
              boxShadow: "inset 0 0 0 1px var(--accent-ring)" }}>
            <Icon size={20} aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className={back ? "text-xl font-bold leading-tight" : "text-2xl font-bold leading-10"}>
            {title ?? def?.label}
          </h1>
          {subtitle && <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>{subtitle}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </header>
  );
}
