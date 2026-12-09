"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Check, Plus, Loader2 } from "lucide-react";

interface Place {
  id: number;
  name: string;
  playCount: number;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
}

/**
 * Free-text field with suggestions: locations are plain strings on BGG, so a
 * new place must always be typeable — the registry only saves the retyping.
 * The + registers what's typed right away (like "Nuovo" for players), so a
 * new place is an explicit action instead of a side effect of saving the play.
 */
export default function PlacePicker({ value, onChange }: Props) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen]     = useState(false);
  const [adding, setAdding] = useState(false);
  const [err, setErr]       = useState<string | null>(null);
  const boxRef   = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/places")
      .then(r => r.json())
      .then(d => setPlaces(d.places ?? []))
      .catch(() => setPlaces([]));
  }, []);

  // Close when clicking outside, so the list can't cover the rest of the form.
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const query = value.trim().toLowerCase();
  const matches = query
    ? places.filter(p => p.name.toLowerCase().includes(query))
    : places;
  const isNew = !!value.trim() && !places.some(p => p.name.toLowerCase() === query);

  /** Registers the typed place now and selects it; empty field → start typing. */
  async function addPlace() {
    const name = value.trim();
    if (!name) { inputRef.current?.focus(); setOpen(true); return; }
    if (!isNew || adding) return;
    setAdding(true);
    setErr(null);
    try {
      const res = await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error ?? "Luogo non salvato"); return; }
      setPlaces(prev => (prev.some(p => p.id === data.id) ? prev : [...prev, { ...data, playCount: data.playCount ?? 0 }]));
      onChange(data.name);
      setOpen(false);
    } catch {
      setErr("Connessione assente, luogo non salvato");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="relative" ref={boxRef}>
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <MapPin size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--text-muted)" }} />
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={e => { onChange(e.target.value); setOpen(true); setErr(null); }}
            onFocus={() => setOpen(true)}
            className="w-full pl-8"
            placeholder="es. Casa Roma"
          />
        </div>
        <button type="button" onClick={addPlace}
          disabled={adding || (!!value.trim() && !isNew)}
          title={!value.trim() ? "Nuovo luogo: scrivi il nome" : isNew ? `Aggiungi "${value.trim()}" ai luoghi` : "Luogo già salvato"}
          aria-label="Aggiungi luogo"
          className="btn-ghost p-2 flex-shrink-0 disabled:opacity-40"
          style={{ border: "1px solid var(--border)", color: "var(--accent-blue-light)" }}>
          {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
        </button>
      </div>
      {err && (
        <p className="text-xs mt-1" style={{ color: "var(--accent-red-light)" }}>{err}</p>
      )}

      {open && (matches.length > 0 || isNew) && (
        <div className="absolute z-10 left-0 right-0 mt-1 rounded-lg shadow-xl max-h-48 overflow-y-auto"
          style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
          {matches.map(p => (
            <button key={p.id} type="button"
              onClick={() => { onChange(p.name); setOpen(false); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-black/20">
              <MapPin size={12} style={{ color: "var(--text-muted)" }} className="flex-shrink-0" />
              <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{p.name}</span>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>{p.playCount}</span>
              {p.name === value && <Check size={12} style={{ color: "#4ade80" }} />}
            </button>
          ))}
          {isNew && (
            <button type="button" onClick={addPlace} disabled={adding}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm border-t transition-colors hover:bg-black/20"
              style={{ borderColor: "var(--border)", color: "var(--accent-blue-light)" }}>
              <Plus size={12} className="flex-shrink-0" />
              <span className="flex-1 truncate">
                Aggiungi <strong style={{ color: "var(--text-primary)" }}>{value.trim()}</strong> ai luoghi
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
