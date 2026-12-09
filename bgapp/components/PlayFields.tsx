"use client";

import { asWinMode, WIN_MODES, type WinMode } from "@/lib/winner";
import PlayerPicker, { IncompleteToggle, type PlayPlayer } from "./PlayerPicker";
import PlacePicker from "./PlacePicker";

const Label = ({ children }: { children: React.ReactNode }) => (
  <label className="field-label" style={{ color: "var(--text-secondary)" }}>{children}</label>
);

interface Props {
  date: string;          setDate: (v: string) => void;
  quantity: string;      setQuantity: (v: string) => void;
  duration: string;      setDuration: (v: string) => void;
  location: string;      setLocation: (v: string) => void;
  winMode: WinMode;      setWinMode: (v: WinMode) => void;
  incomplete: boolean;   setIncomplete: (v: boolean) => void;
  players: PlayPlayer[]; setPlayers: (v: PlayPlayer[]) => void;
  notes: string;         setNotes: (v: string) => void;
}

/**
 * The fields a play has, the same in "Registra partita" and "Modifica partita".
 * One copy on purpose: kept twice, the two modals drifted (the "incomplete" box
 * existed only when editing, a layout fix had to land in both). State stays in
 * each modal, so their save handlers are untouched.
 *
 * Luogo gets the full row: it carries the + and needs room for the name, and the
 * modal is narrow on desktop too, so a half row was cramped everywhere.
 */
export default function PlayFields(p: Props) {
  return (
    <>
      <div className="grid grid-cols-4 gap-3">
        <div className="col-span-2">
          <Label>Data *</Label>
          <input type="date" value={p.date} onChange={e => p.setDate(e.target.value)} className="w-full" required />
        </div>
        <div>
          <Label>Durata</Label>
          <input type="number" min="0" inputMode="numeric" value={p.duration}
            onChange={e => p.setDuration(e.target.value)} className="w-full" placeholder="min" />
        </div>
        <div>
          <Label>Quantità</Label>
          <input type="number" min="1" max="99" inputMode="numeric" value={p.quantity}
            onChange={e => p.setQuantity(e.target.value)} className="w-full" />
        </div>
      </div>

      <div>
        <Label>Luogo</Label>
        <PlacePicker value={p.location} onChange={p.setLocation} />
      </div>

      <div>
        <Label>Modalità vittoria</Label>
        <select value={p.winMode} onChange={e => p.setWinMode(asWinMode(e.target.value))} className="w-full text-sm">
          {WIN_MODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>

      <IncompleteToggle checked={p.incomplete} onChange={p.setIncomplete} />

      <PlayerPicker players={p.players} onChange={p.setPlayers} winMode={p.winMode} noWinners={p.incomplete} />

      <div>
        <Label>Note</Label>
        <textarea value={p.notes} onChange={e => p.setNotes(e.target.value)}
          rows={2} className="w-full resize-none text-sm" placeholder="Note…" />
      </div>
    </>
  );
}
