"use client";
import { dayInput } from "@/lib/dates";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Save, Loader2, RefreshCw, ExternalLink, User, Calendar, AlertTriangle } from "lucide-react";
import BggSearch from "@/components/BggSearch";
import SleeveEditor from "@/components/SleeveEditor";
import DateInput from "@/components/DateInput";
import LocationPicker from "@/components/LocationPicker";
import { useToast } from "@/components/Toast";
import type { BggGameDetail } from "@/lib/bgg";
import { apiFetch } from "@/lib/fetchClient";
import { useStatuses } from "@/components/StatusProvider";
import { GAME_TYPES, INSERT_OPTIONS, gameTypeFromBgg } from "@/lib/types";
import { WIN_MODES, asWinMode } from "@/lib/winner";
import BaseGamePicker, { type BaseGame } from "@/components/BaseGamePicker";
import SourceSelect, { type Source } from "@/components/PreorderSourceSelect";
import { dec } from "@/lib/format";
import { useKeyedState } from "@/lib/useKeyedState";
import CoverImage from "@/components/CoverImage";

type Mode = "collection" | "wishlist";

interface Props {
  mode: Mode;
  initialData?: Record<string, unknown>;
  id?: number;
  returnUrl?: string;
}

function parseDesigners(val: unknown): string[] {
  try { return JSON.parse(String(val ?? "[]")); } catch { return []; }
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <label className="field-label"
    style={{ color: "var(--text-secondary)" }}>
    {children}
  </label>
);

export default function GameForm({ mode, initialData, id, returnUrl }: Props) {
  const router = useRouter();
  const { show } = useToast();
  const statuses = useStatuses();
  const isWishlist = mode === "wishlist";
  const backUrl = returnUrl ?? (isWishlist ? "/wishlist" : "/collection");
  const [saving, setSaving] = useState(false);

  // BGG data
  const [bggId, setBggId]           = useState<number | null>(initialData?.bggId ? Number(initialData.bggId) : null);
  const [thumbnail, setThumbnail]   = useState(String(initialData?.thumbnail ?? ""));
  const [image, setImage]           = useState(String(initialData?.image ?? ""));
  const [description, setDescription] = useState(String(initialData?.description ?? ""));
  const [designers, setDesigners]   = useState<string[]>(parseDesigners(initialData?.designers));
  const [mechanics, setMechanics]   = useState<string[]>(parseDesigners(initialData?.mechanics));
  const [bggRating, setBggRating]   = useState(String(initialData?.bggRating ?? ""));
  const [bggWeight, setBggWeight]   = useState(String(initialData?.bggWeight ?? ""));
  const [minPlayers, setMinPlayers] = useState(String(initialData?.minPlayers ?? ""));
  const [maxPlayers, setMaxPlayers] = useState(String(initialData?.maxPlayers ?? ""));
  const [playTime, setPlayTime]     = useState(String(initialData?.playTime ?? ""));
  const [yearPublished, setYearPublished] = useState(String(initialData?.yearPublished ?? ""));

  // Game fields
  const [name, setName]             = useState(String(initialData?.name ?? ""));
  const [type, setType]             = useState(String(initialData?.type ?? "Base"));
  const [status, setStatus]         = useState(String(initialData?.status ?? (isWishlist ? "" : "InCollezione")));
  const [winMode, setWinMode]       = useState(asWinMode(initialData?.winMode as string | undefined));
  const [expansionOf, setExpansionOf] = useState<BaseGame | null>(() => {
    const e = initialData?.expansionOf as { id?: number; name?: string } | null | undefined;
    return e?.id && e.name ? { id: e.id, name: e.name } : null;
  });
  const [locationId, setLocationId] = useState<number | null>(
    initialData?.locationId != null ? Number(initialData.locationId) : null
  );
  const [playedBefore, setPlayedBefore] = useState(initialData?.playedBefore === true);
  const [cost, setCost]             = useState(String(initialData?.cost ?? ""));
  const [salePrice, setSalePrice]   = useState(String(initialData?.salePrice ?? ""));
  const [insert, setInsert]         = useState(String(initialData?.insert ?? "No"));
  const [purchaseDate, setPurchaseDate] = useState(dayInput(initialData?.purchaseDate));
  const [saleDate, setSaleDate]         = useState(dayInput(initialData?.saleDate));
  const [valueRange, setValueRange]     = useState(String(initialData?.valueRange ?? ""));
  const [desirability, setDesirability] = useState(String(initialData?.desirability ?? "3"));
  const [notes, setNotes]               = useState(String(initialData?.notes ?? ""));
  // Preordine: gli stessi campi della pagina Preordini, qui solo con stato Preordinato.
  const [preorderSourceId, setPreorderSourceId] = useState<number | null>(
    initialData?.preorderSourceId != null ? Number(initialData.preorderSourceId) : null
  );
  const [preorderPaid, setPreorderPaid] = useState(initialData?.preorderPaid === true);
  const [preorderEta, setPreorderEta]   = useState(dayInput(initialData?.preorderEta));
  const [sources, setSources]           = useState<Source[] | null>(null);
  // Le provenienze si caricano solo quando servono.
  useEffect(() => {
    if (status !== "Preordinato" || sources) return;
    apiFetch<{ sources: Source[] }>("/api/preorder-sources")
      .then((r) => setSources(r.ok && r.data ? r.data.sources : []));
  }, [status, sources]);

  // Bustine normalizzate
  function extractSleevesFromInitial(data: Record<string, unknown>): { sleeveId: number; qty: number }[] {
    if (!Array.isArray(data.gameSleeves)) return [];
    return data.gameSleeves.map((gs: { sleeveId: number; qty: number }) => ({ sleeveId: gs.sleeveId, qty: gs.qty }));
  }
  const [sleevesData, setSleevesData] = useState<{ sleeveId: number; qty: number }[]>(
    extractSleevesFromInitial(initialData ?? {})
  );

  // Whether we're in "bgg selected" mode
  const [bggSelected, setBggSelected] = useState(!!bggId);

  // Duplicate detection: the answer belongs to the bggId it was asked for, so
  // a new (or cleared) id starts with none, in render (lib/useKeyedState).
  type Duplicate = { kind: "collection" | "wishlist"; id: number; name: string; status?: string };
  const [duplicate, setDuplicate] = useKeyedState<number | null, Duplicate | null>(bggId, () => null);

  useEffect(() => {
    if (!bggId) return;
    let cancelled = false;
    (async () => {
      const [colRes, wishRes] = await Promise.all([
        fetch(`/api/games?bggId=${bggId}&limit=1`),
        fetch(`/api/wishlist?bggId=${bggId}`),
      ]);
      if (cancelled) return;
      if (colRes.ok) {
        const data = await colRes.json();
        // Self-exclusion only applies when THIS form is editing that same
        // collection game — a wishlist form's id lives in a different sequence.
        const hit = (data.games ?? []).find((g: { id: number }) => !(!isWishlist && g.id === id));
        if (hit) { setDuplicate({ kind: "collection", id: hit.id, name: hit.name, status: hit.status }); return; }
      }
      if (wishRes.ok) {
        const list = await wishRes.json();
        const hit = (Array.isArray(list) ? list : []).find((g: { id: number }) => !(isWishlist && g.id === id));
        if (hit) { setDuplicate({ kind: "wishlist", id: hit.id, name: hit.name }); return; }
      }
      setDuplicate(null);
    })();
    return () => { cancelled = true; };
  }, [bggId, id, isWishlist, setDuplicate]);

  function applyBggData(game: BggGameDetail) {
    setName(game.name);
    setBggId(game.id);
    setBggSelected(true);
    if (game.thumbnail)    setThumbnail(game.thumbnail);
    if (game.image)        setImage(game.image);
    if (game.description)  setDescription(game.description);
    if (game.designers?.length) setDesigners(game.designers);
    if (game.mechanics?.length) setMechanics(game.mechanics);
    if (game.bggRating)    setBggRating(game.bggRating.toFixed(2));
    if (game.bggWeight)    setBggWeight(game.bggWeight.toFixed(2));
    if (game.minPlayers)   setMinPlayers(String(game.minPlayers));
    if (game.maxPlayers)   setMaxPlayers(String(game.maxPlayers));
    if (game.playTime)     setPlayTime(String(game.playTime));
    if (game.yearPublished) setYearPublished(String(game.yearPublished));
  }

  // A BGG game just picked: its type comes from BGG, and stays editable here.
  // Not in applyBggData, which "Aggiorna" also runs: that one must keep a
  // type chosen by hand ("Base + Espansione").
  function pickBggGame(game: BggGameDetail) {
    applyBggData(game);
    setType(gameTypeFromBgg(game.bggType));
  }

  function clearBgg() {
    setBggId(null);
    setBggSelected(false);
    setThumbnail("");
    setImage("");
    setDescription("");
    setDesigners([]);
    setMechanics([]);
    setBggRating("");
    setBggWeight("");
    setMinPlayers("");
    setMaxPlayers("");
    setPlayTime("");
    setYearPublished("");
  }

  async function refreshFromBgg() {
    if (!bggId) return;
    setSaving(true);
    try {
      const res = await apiFetch<BggGameDetail>(`/api/bgg?id=${bggId}`);
      if (res.ok && res.data) applyBggData(res.data);
      else show("Impossibile caricare i dati da BGG.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { show("Inserisci il nome del gioco.", "error"); return; }
    if (duplicate) {
      show(`Gioco già ${duplicate.kind === "collection" ? "in collezione" : "nella wishlist"}: apri la scheda esistente.`, "error");
      return;
    }
    setSaving(true);

    const payload: Record<string, unknown> = {
      bggId: bggId || null,
      name: name.trim(),
      type, insert,
      thumbnail: thumbnail || null,
      image: image || null,
      description: description || null,
      designers: JSON.stringify(designers),
      mechanics: JSON.stringify(mechanics),
      bggRating: bggRating || null,
      bggWeight: bggWeight || null,
      minPlayers: minPlayers || null,
      maxPlayers: maxPlayers || null,
      playTime: playTime || null,
      yearPublished: yearPublished || null,
      notes: notes || null,
    };

    if (isWishlist) {
      payload.valueRange   = valueRange || null;
      payload.desirability = desirability;
      payload.status       = status || null;
    } else {
      payload.status       = status;
      payload.winMode      = winMode;
      payload.locationId   = locationId;
      payload.expansionOfId = type === "Espansione" ? (expansionOf?.id ?? null) : null;
      payload.playedBefore = playedBefore;
      payload.cost         = cost || null;
      payload.salePrice    = salePrice || null;
      payload.purchaseDate = purchaseDate || null;
      payload.saleDate     = status === "Venduto" ? (saleDate || null) : null;
      // Solo per i preordinati: per gli altri stati i campi restano come sono
      // (un gioco arrivato tiene la sua provenienza).
      if (status === "Preordinato") {
        payload.preorderSourceId = preorderSourceId;
        payload.preorderPaid     = preorderPaid;
        payload.preorderEta      = preorderEta || null;
      }
      payload.sleeves      = sleevesData;
    }

    const base   = isWishlist ? "/api/wishlist" : "/api/games";
    const url    = id ? `${base}/${id}` : base;
    const method = id ? "PUT" : "POST";

    try {
      const res = await apiFetch<{
        bgg?: { pushed?: boolean; pending?: boolean; error?: string };
        insufficient?: { size: string; label: string | null; requested: number; available: number }[];
        error?: string;
        existing?: { kind: "collection" | "wishlist"; id: number; name: string };
      }>(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.networkError) { show("Connessione assente. Riprova.", "error"); return; }
      if (res.timedOut) {
        // Saved locally first, server-side, so it almost certainly landed.
        show(`Salvataggio lento: ${id ? "modifiche" : "gioco"} probabilmente salvat${id ? "e" : "o"}, verifica nell'elenco.`);
        router.push(backUrl);
        router.refresh();
        return;
      }
      if (!res.ok) {
        if (res.status === 409 && res.data?.error === "duplicate") {
          const ex = res.data.existing;
          setDuplicate(ex ? { kind: ex.kind, id: ex.id, name: ex.name } : null);
          show(ex ? `"${ex.name}" è già ${ex.kind === "collection" ? "in collezione" : "nella wishlist"}.` : "Gioco già presente.", "error");
        } else if (res.status === 409) {
          const items = res.data?.insufficient ?? [];
          const detail = items.map(i => `${i.label || i.size}: servono ${i.requested}, disponibili ${i.available}`).join("; ");
          show(`Magazzino bustine insufficiente. ${detail}. Rifornisci dalla pagina Bustine.`, "error");
        } else {
          show(res.data?.error ?? "Errore durante il salvataggio", "error");
        }
        return;
      }

      // Saved locally either way; only the BGG status push can fail on its own.
      if (res.data?.bgg?.error) {
        show(`Salvato, ma non su BGG: ${res.data.bgg.error}`, "error");
      } else if (res.data?.bgg?.pending) {
        show(`${id ? "Modifiche salvate" : "Gioco aggiunto"}. Sincronizzazione BGG in corso.`);
      } else {
        show(id ? "Modifiche salvate" : "Gioco aggiunto");
      }
      router.push(backUrl);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!id || !confirm("Eliminare definitivamente questo gioco? Verrà rimosso anche dalla collezione BGG.")) return;
    const base = isWishlist ? "/api/wishlist" : "/api/games";
    const res = await apiFetch<{ error?: string; hint?: string }>(`${base}/${id}`, { method: "DELETE" });

    if (res.ok) {
      show("Gioco eliminato");
      router.push(backUrl);
      router.refresh();
      return;
    }
    if (res.networkError) { show("Connessione assente. Riprova.", "error"); return; }
    if (res.timedOut)     { show("Eliminazione lenta, riprova tra poco.", "error"); return; }
    // A 409 means BGG still has it: deleting only here would let the next sync
    // bring it straight back, so say why instead of failing vaguely.
    show([res.data?.error, res.data?.hint].filter(Boolean).join(" ") || "Errore durante l'eliminazione", "error");
  }

  const hasBggInfo = !!(thumbnail || image || bggRating || designers.length || description);

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-3xl">

      {duplicate && (
        <div className="card flex items-start gap-2 text-sm"
          style={{ borderLeft: "3px solid var(--warning-text)", color: "var(--text-secondary)" }}>
          <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" style={{ color: "var(--warning-text)" }} />
          <div className="flex-1">
            Questo gioco è già {duplicate.kind === "collection" ? "in collezione" : "nella wishlist"}:{" "}
            <Link
              href={`/${duplicate.kind === "collection" ? "collection" : "wishlist"}/${duplicate.id}`}
              className="underline font-medium"
              style={{ color: "var(--accent-text)" }}>
              {duplicate.name}
            </Link>
            {duplicate.status && <span style={{ color: "var(--text-muted)" }}> · {duplicate.status}</span>}
            <span className="block text-xs mt-1" style={{ color: "var(--text-muted)" }}>
              Un gioco collegato a BGG può esistere una sola volta: apri la scheda
              esistente per modificarlo. Il salvataggio è bloccato.
            </span>
          </div>
        </div>
      )}

      {/* ── BGG Search (primary flow) ── */}
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>
            BoardGameGeek
          </h2>
          {bggId && (
            <div className="flex items-center gap-2">
              <a href={`https://boardgamegeek.com/boardgame/${bggId}`}
                target="_blank" rel="noopener noreferrer"
                className="text-xs flex items-center gap-1"
                style={{ color: "var(--text-muted)" }}>
                <ExternalLink size={11} /> BGG #{bggId}
              </a>
              <button type="button" onClick={refreshFromBgg} disabled={saving}
                className="btn-ghost p-1.5 text-xs flex items-center gap-1"
                style={{ color: "var(--accent-text)" }}>
                {saving ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Aggiorna
              </button>
            </div>
          )}
        </div>

        <BggSearch
          onSelect={pickBggGame}
          selectedName={bggSelected && name ? name : undefined}
          onClear={clearBgg}
          onUseAsName={(n) => { setName(n); setBggId(null); setBggSelected(false); }}
        />
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Il gioco non è su BGG? Cercalo e scegli &laquo;usa come nome&raquo;, oppure scrivi
          direttamente il nome nel campo qui sotto: il collegamento a BGG è facoltativo.
        </p>

        {/* No data yet for a linked game — show a fetch button (new games only) */}
        {!id && !hasBggInfo && bggId && (
          <button type="button" onClick={refreshFromBgg} disabled={saving}
            className="btn-secondary text-sm flex items-center gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Carica copertina e dati da BGG
          </button>
        )}
        {/* Cover + meta — only for new games (edit pages show the hero card above the form) */}
        {!id && hasBggInfo && (
          <div className="flex gap-4 mt-2 p-3 rounded-lg"
            style={{ backgroundColor: "var(--bg-elevated)" }}>
            <CoverImage cover={{ thumbnail, image }} size={96} alt={name} className="rounded flex-shrink-0" />
            <div className="flex-1 min-w-0 space-y-1.5">
              {designers.length > 0 && (
                <p className="text-sm flex items-center gap-1.5"
                  style={{ color: "var(--text-secondary)" }}>
                  <User size={13} style={{ color: "var(--text-muted)" }} />
                  {designers.join(", ")}
                </p>
              )}
              {yearPublished && (
                <p className="text-sm flex items-center gap-1.5"
                  style={{ color: "var(--text-secondary)" }}>
                  <Calendar size={13} style={{ color: "var(--text-muted)" }} />
                  {yearPublished}
                </p>
              )}
              <div className="flex flex-wrap gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
                {bggRating && <span>★ {dec(parseFloat(bggRating), 1)}</span>}
                {bggWeight && <span>⚖ {dec(parseFloat(bggWeight), 1)}</span>}
                {minPlayers && maxPlayers && <span>👥 {minPlayers}–{maxPlayers}</span>}
                {playTime && <span>⏱ {playTime}&apos;</span>}
              </div>
              {mechanics.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {mechanics.slice(0, 6).map(m => (
                    <span key={m} className="text-xs px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: "var(--bg-card)", color: "var(--text-muted)", border: "1px solid var(--border)" }}>
                      {m}
                    </span>
                  ))}
                  {mechanics.length > 6 && (
                    <span className="text-xs" style={{ color: "var(--text-muted)" }}>+{mechanics.length - 6}</span>
                  )}
                </div>
              )}
              {description && (
                <p className="text-xs leading-relaxed line-clamp-3 mt-1"
                  style={{ color: "var(--text-muted)" }}>
                  {description}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Nome + tipo + status ── */}
      <div className="card space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>
          Informazioni
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Label>Nome *</Label>
            <input type="text" required value={name}
              onChange={e => setName(e.target.value)}
              className="w-full" placeholder="Nome del gioco" />
          </div>
          <div>
            <Label>Tipo</Label>
            <select value={type} onChange={e => setType(e.target.value)} className="w-full">
              {GAME_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {!isWishlist && type === "Espansione" && (
            <div className="sm:col-span-2">
              <Label>Espansione per</Label>
              <BaseGamePicker value={expansionOf} onChange={setExpansionOf} excludeId={id} />
            </div>
          )}

          {isWishlist ? (
            <>
              <div>
                <Label>Desiderabilità (1–5)</Label>
                <select value={desirability} onChange={e => setDesirability(e.target.value)} className="w-full">
                  {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} {"★".repeat(n)}</option>)}
                </select>
              </div>
              <div>
                <Label>Valore stimato</Label>
                <input type="text" value={valueRange} onChange={e => setValueRange(e.target.value)}
                  className="w-full" placeholder="es. 50–70" />
              </div>
            </>
          ) : (
            <>
              <div>
                <Label>Stato</Label>
                <select value={status} onChange={e => setStatus(e.target.value)} className="w-full">
                  {statuses
                    .filter(s => !s.hidden || s.key === status)
                    .map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <Label>Modalità vittoria</Label>
                <select value={winMode} onChange={e => setWinMode(asWinMode(e.target.value))} className="w-full">
                  {WIN_MODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <Label>Posizione</Label>
                <LocationPicker value={locationId} onChange={setLocationId} />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={playedBefore}
                    onChange={e => setPlayedBefore(e.target.checked)} />
                  <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    Già giocato, partite non registrate
                    <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                      Lo toglie dall&apos;elenco &laquo;mai giocati&raquo; anche senza partite a registro.
                    </span>
                  </span>
                </label>
              </div>
              <div>
                <Label>Costo acquisto (€)</Label>
                <input type="number" step="0.01" min="0" value={cost}
                  onChange={e => setCost(e.target.value)} className="w-full" placeholder="0.00" />
              </div>
              <div>
                <Label>Prezzo vendita (€)</Label>
                <input type="number" step="0.01" min="0" value={salePrice}
                  onChange={e => {
                    const v = e.target.value;
                    setSalePrice(v);
                    // Un prezzo di vendita = venduto: lo stato segue subito.
                    // Solo in avanti, così cancellare il prezzo non forza di nuovo lo stato.
                    if (parseFloat(v) > 0 && status !== "Venduto") setStatus("Venduto");
                  }}
                  className="w-full" placeholder="0.00" />
              </div>
              <div>
                <Label>Data acquisto</Label>
                <DateInput value={purchaseDate} onChange={setPurchaseDate} className="w-full" />
              </div>
              {/* Solo per i venduti: una data di vendita su un gioco in casa è un errore
                  (era capitato). Mettere un prezzo porta lo stato a Venduto e la fa apparire. */}
              {status === "Venduto" && (
                <div>
                  <Label>Data vendita</Label>
                  <DateInput value={saleDate} onChange={setSaleDate} className="w-full" />
                </div>
              )}
              {status === "Preordinato" && (
                <>
                  <div className="sm:col-span-2">
                    <Label>Provenienza</Label>
                    {sources
                      ? <SourceSelect value={preorderSourceId} sources={sources} onChange={setPreorderSourceId}
                          onCreated={(s) => setSources((prev) => (prev ?? []).some((x) => x.id === s.id) ? prev
                            : [...(prev ?? []), s].sort((a, b) => a.name.localeCompare(b.name)))} />
                      : <p className="text-xs py-2" style={{ color: "var(--text-muted)" }}>Caricamento…</p>}
                  </div>
                  <div>
                    <Label>Consegna prevista</Label>
                    <DateInput value={preorderEta} onChange={setPreorderEta} className="w-full" />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 cursor-pointer text-sm" style={{ color: "var(--text-secondary)" }}>
                      <input type="checkbox" checked={preorderPaid} onChange={(e) => setPreorderPaid(e.target.checked)} />
                      Già pagato
                    </label>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Componenti + bustine ── */}
      {!isWishlist && (
        <div className="card space-y-4">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>
            Componenti
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Inserto</Label>
              <select value={insert} onChange={e => setInsert(e.target.value)} className="w-full">
                {INSERT_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label>Formati bustine</Label>
            <SleeveEditor value={sleevesData} onChange={setSleevesData} />
          </div>
        </div>
      )}

      {/* ── Note ── */}
      <div className="card">
        <Label>Note</Label>
        <textarea value={notes} onChange={e => setNotes(e.target.value)}
          rows={3} className="w-full resize-none" placeholder="Note aggiuntive…" />
      </div>

      {/* ── Actions ── */}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving || !!duplicate} className="btn-primary">
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {id ? "Salva modifiche" : "Aggiungi gioco"}
        </button>
        <button type="button" className="btn-secondary" onClick={() => router.back()}>
          Annulla
        </button>
        {id && (
          <button type="button" onClick={handleDelete}
            className="ml-auto text-sm px-3 py-1.5 rounded border transition-colors"
            style={{ borderColor: "var(--danger)", color: "var(--danger-text)" }}>
            Elimina
          </button>
        )}
      </div>
    </form>
  );
}
