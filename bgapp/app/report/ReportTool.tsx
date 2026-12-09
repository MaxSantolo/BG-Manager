"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, Image as ImageIcon, Calendar, Dices, Clock, Sparkles, AlertCircle, X } from "lucide-react";
import DateInput from "@/components/DateInput";
import RemoteImage from "@/components/RemoteImage";
import { useKeyedState } from "@/lib/useKeyedState";
import { useDownload } from "@/lib/useDownload";
import {
  DEFAULT_TITLE, LIMITS, reportQuery,
  type ReportFormat, type ReportLayout, type ReportOptions,
} from "@/lib/reportLayout";

interface ReportSummary {
  totalPlays: number;
  totalGames: number;
  totalMinutes: number;
  totalNew: number;
  games: unknown[];
}

export interface Preset { label: string; from: string; to: string }

const LAYOUT_CHOICES: { value: ReportLayout; label: string }[] = [
  { value: "collage", label: "Collage" },
  { value: "grid",    label: "Griglia" },
  { value: "list",    label: "Classifica" },
];
const FORMAT_CHOICES: { value: ReportFormat; label: string }[] = [
  { value: "wide",   label: "Largo" },
  { value: "square", label: "Quadrato" },
  { value: "story",  label: "Storia" },
];
const LIMIT_CHOICES = LIMITS.map(n => ({ value: n, label: n === 0 ? "Tutti" : `Primi ${n}` }));

function Choice<T extends string | number>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(o => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className="px-3 py-1.5 rounded-full text-sm font-medium transition-colors"
          style={{
            backgroundColor: value === o.value ? "var(--accent-red)" : "var(--bg-elevated)",
            color: value === o.value ? "var(--text-primary)" : "var(--text-secondary)",
            border: `1px solid ${value === o.value ? "var(--accent-red)" : "var(--border)"}`,
          }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-sm" style={{ color: "var(--text-secondary)" }}>{children}</span>
    </label>
  );
}

export default function ReportTool({ presets }: { presets: Preset[] }) {
  // Defaults come from the server so "today" is computed once, in the user's
  // timezone, with no hydration mismatch.
  const [from, setFrom]     = useState(presets[0].from);
  const [to, setTo]         = useState(presets[0].to);
  const [title, setTitle]   = useState(DEFAULT_TITLE);
  const [layout, setLayout] = useState<ReportLayout>("collage");
  const [format, setFormat] = useState<ReportFormat>("wide");
  const [limit, setLimit]   = useState<number>(0);
  const [badges, setBadges] = useState(true);
  const [hours, setHours]   = useState(true);
  const [news, setNews]     = useState(true);
  const { state: download, start: startDownload, cancel: cancelDownload } = useDownload();

  // The numbers above the preview: the answer belongs to its range (lib/useKeyedState).
  const rangeKey = `${from}|${to}`;
  const [summary, setSummary] = useKeyedState<string, ReportSummary | null>(rangeKey, () => null);
  const loading = summary === null;

  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    fetch(`/api/report?from=${from}&to=${to}`)
      .then(r => r.json())
      .then(d => { if (!cancelled) setSummary(d); })
      .catch(() => { if (!cancelled) setSummary({ totalPlays: 0, totalGames: 0, totalMinutes: 0, totalNew: 0, games: [] }); });
    return () => { cancelled = true; };
  }, [from, to, setSummary]);

  // Typing a title shouldn't render an image per keystroke.
  const [settledTitle, setSettledTitle] = useState(title);
  useEffect(() => {
    const t = setTimeout(() => setSettledTitle(title), 700);
    return () => clearTimeout(t);
  }, [title]);

  const options: ReportOptions = { from, to, title, layout, format, limit, badges, hours, news };
  const imageUrl   = `/api/report/image?${reportQuery(options)}`;
  const previewUrl = `/api/report/image?${reportQuery({ ...options, title: settledTitle })}`;
  // The preview IS the image: one renderer for screen and download.
  const [preview, setPreview] = useKeyedState<string, "loading" | "ready" | "error">(previewUrl, () => "loading");

  // The preview's cache usually makes the download instant; it can be cancelled when it isn't.
  const downloadImage = () => startDownload(imageUrl, `partite-${from}_${to}-${layout}-${format}.png`);

  const totalHours = summary ? Math.round(summary.totalMinutes / 60) : 0;
  const activePreset = presets.find(p => p.from === from && p.to === to)?.label;
  const hasGames = !!summary?.games.length;

  return (
    <div className="space-y-6">
      <div className="card space-y-4">
        <div className="flex flex-wrap gap-2">
          {presets.map(p => (
            <button key={p.label} type="button"
              onClick={() => { setFrom(p.from); setTo(p.to); }}
              className="px-3 py-1.5 rounded-full text-sm font-medium transition-colors"
              style={{
                backgroundColor: activePreset === p.label ? "var(--accent-red)" : "var(--bg-elevated)",
                color: activePreset === p.label ? "var(--text-primary)" : "var(--text-secondary)",
                border: `1px solid ${activePreset === p.label ? "var(--accent-red)" : "var(--border)"}`,
              }}>
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="field-label" style={{ color: "var(--text-secondary)" }}>Dal</label>
            <DateInput value={from} onChange={setFrom} className="w-full" />
          </div>
          <div>
            <label className="field-label" style={{ color: "var(--text-secondary)" }}>Al</label>
            <DateInput value={to} onChange={setTo} className="w-full" />
          </div>
          <div>
            <label className="field-label" style={{ color: "var(--text-secondary)" }}>Titolo</label>
            <input type="text" value={title} onChange={e => setTitle(e.target.value)}
              className="w-full" maxLength={60} placeholder={DEFAULT_TITLE} />
          </div>
        </div>
      </div>

      <div className="card space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <span className="field-label" style={{ color: "var(--text-secondary)" }}>Impaginazione</span>
            <Choice value={layout} options={LAYOUT_CHOICES} onChange={setLayout} />
          </div>
          <div className="space-y-1.5">
            <span className="field-label" style={{ color: "var(--text-secondary)" }}>Formato</span>
            <Choice value={format} options={FORMAT_CHOICES} onChange={setFormat} />
          </div>
          <div className="space-y-1.5">
            <span className="field-label" style={{ color: "var(--text-secondary)" }}>Giochi</span>
            <Choice value={limit} options={LIMIT_CHOICES} onChange={setLimit} />
          </div>
        </div>
        <div className="space-y-2">
          {layout !== "list" && (
            <Check checked={badges} onChange={setBadges}>Numero di partite sulle copertine giocate più volte</Check>
          )}
          <Check checked={hours} onChange={setHours}>
            Ore per gioco{layout === "list" ? "" : " (sulle copertine abbastanza grandi)"}
          </Check>
          <Check checked={news} onChange={setNews}>Segna i giochi nuovi (prima partita in assoluto nel periodo)</Check>
        </div>
      </div>

      {/* summary + export */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4 text-sm flex-wrap" style={{ color: "var(--text-secondary)" }}>
          {loading ? (
            <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Calcolo…</span>
          ) : summary ? (
            <>
              <span className="flex items-center gap-1.5"><Dices size={14} />
                <strong style={{ color: "var(--text-primary)" }}>{summary.totalPlays}</strong> partite</span>
              <span className="flex items-center gap-1.5"><ImageIcon size={14} />
                <strong style={{ color: "var(--text-primary)" }}>{summary.totalGames}</strong> giochi</span>
              {totalHours > 0 && (
                <span className="flex items-center gap-1.5"><Clock size={14} />
                  <strong style={{ color: "var(--text-primary)" }}>{totalHours}</strong> ore</span>
              )}
              {summary.totalNew > 0 && (
                <span className="flex items-center gap-1.5"><Sparkles size={14} />
                  <strong style={{ color: "var(--text-primary)" }}>{summary.totalNew}</strong> nuovi</span>
              )}
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {download === "error" && (
            <span className="flex items-center gap-1.5 text-sm" style={{ color: "var(--accent-red-light)" }}>
              <AlertCircle size={14} /> Scaricamento non riuscito
            </span>
          )}
          {download === "busy" && (
            <button type="button" onClick={cancelDownload}
              className="btn-secondary text-sm flex items-center gap-2">
              <X size={14} /> Annulla
            </button>
          )}
          <button type="button" onClick={downloadImage}
            disabled={download === "busy" || loading || !hasGames}
            className="btn-primary text-sm flex items-center gap-2">
            {download === "busy"
              ? <><Loader2 size={14} className="animate-spin" /> Genero l&apos;immagine…</>
              : <><Download size={14} /> Scarica immagine</>}
          </button>
        </div>
      </div>

      {/* preview: the real image */}
      {loading ? (
        <div className="card flex items-center gap-2 text-sm" style={{ color: "var(--text-muted)" }}>
          <Loader2 size={15} className="animate-spin" /> Caricamento…
        </div>
      ) : !hasGames ? (
        <div className="card text-center py-10">
          <Calendar size={22} className="mx-auto mb-2" style={{ color: "var(--text-muted)" }} />
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Nessuna partita in questo periodo.
          </p>
        </div>
      ) : (
        <div className="card space-y-3">
          {/* No key: while the next image renders the browser keeps the last one on
              screen (dimmed) instead of collapsing the card. */}
          <div className="relative flex justify-center" style={{ minHeight: preview === "ready" ? undefined : 240 }}>
            <RemoteImage src={previewUrl} eager alt="Anteprima del report"
              onLoad={() => setPreview("ready")} onError={() => setPreview("error")}
              className={`rounded ${format === "story" ? "max-h-[75vh] w-auto" : "w-full h-auto"}`}
              style={{ opacity: preview === "ready" ? 1 : 0.35, transition: "opacity 150ms" }} />
            {preview === "loading" && (
              <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm"
                style={{ color: "var(--text-secondary)" }}>
                <Loader2 size={16} className="animate-spin" /> Genero l&apos;anteprima…
              </div>
            )}
            {preview === "error" && (
              <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm"
                style={{ color: "var(--accent-red-light)" }}>
                <AlertCircle size={16} /> Anteprima non riuscita: riprova o cambia impostazioni.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
