"use client";

import { useState } from "react";
import { Save, Loader2, Eye, EyeOff, CheckCircle, RefreshCw, AlertCircle } from "lucide-react";

interface Props {
  initialUsername: string;
  /** Whether a password is stored — never the password itself (it stays server-side). */
  initialHasPassword: boolean;
  /** Whether a pasted session cookie is stored — never the value. */
  initialHasCookie: boolean;
  initialAutoSync: boolean;
  initialLastSync: string | null;
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <label className="field-label"
    style={{ color: "var(--text-secondary)" }}>{children}</label>
);

function formatSync(date: Date): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

export default function SettingsForm({
  initialUsername, initialHasPassword, initialHasCookie, initialAutoSync, initialLastSync,
}: Props) {
  const [username, setUsername] = useState(initialUsername);
  // The password field is write-only: it starts empty and we never receive the
  // stored value. A blank field means "leave the saved password unchanged".
  const [password, setPassword] = useState("");
  const [cookie, setCookie]     = useState("");
  const [storedCookie, setStoredCookie] = useState(initialHasCookie);
  const [autoSync, setAutoSync] = useState(initialAutoSync);
  const [lastSync, setLastSync] = useState(initialLastSync);
  const [showPw, setShowPw]     = useState(false);
  const [saving, setSaving]     = useState(false);
  const [saved, setSaved]       = useState(false);
  const [saveErr, setSaveErr]   = useState<string | null>(null);
  // Whether the server holds a password — reported by the API, never the value.
  const [storedPw, setStoredPw] = useState(initialHasPassword);

  const [syncing, setSyncing]   = useState(false);
  const [syncMsg, setSyncMsg]   = useState<{ text: string; ok: boolean } | null>(null);

  async function persist(next: { autoSyncOnStart?: boolean; bggPassword?: string; clearBggPassword?: boolean; bggCookie?: string; clearBggCookie?: boolean } = {}) {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bggUsername: username.trim() || null,
        // Only send the password/cookie when the user typed one; blank = leave as-is.
        ...(password ? { bggPassword: password } : {}),
        ...(cookie ? { bggCookie: cookie } : {}),
        autoSyncOnStart: autoSync,
        ...next,
      }),
    });
    if (!res.ok) throw new Error(`Salvataggio fallito (${res.status})`);
    const data = await res.json();
    setStoredPw(!!data.hasPassword);
    setStoredCookie(!!data.hasCookie);
    return data;
  }

  async function clearCookie() {
    setSaving(true);
    setSaveErr(null);
    try {
      await persist({ clearBggCookie: true });
      setCookie("");
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Operazione fallita");
    } finally {
      setSaving(false);
    }
  }

  async function clearPassword() {
    setSaving(true);
    setSaveErr(null);
    try {
      await persist({ clearBggPassword: true });
      setPassword("");
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Operazione fallita");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveErr(null);
    try {
      await persist();
      setPassword("");          // back to the write-only empty state
      setCookie("");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Salvataggio fallito");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAutoSync() {
    const next = !autoSync;
    setAutoSync(next);
    try {
      await persist({ autoSyncOnStart: next });
    } catch (err) {
      setAutoSync(!next);   // revert the optimistic flip on failure
      setSaveErr(err instanceof Error ? err.message : "Salvataggio fallito");
    }
  }

  async function syncNow() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res  = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = await res.json();

      if (data.skipped === "no-credentials") {
        setSyncMsg({ text: "Salva prima username e password BGG.", ok: false });
      } else if (!res.ok || data.error) {
        setSyncMsg({ text: data.error ?? `Errore ${res.status}`, ok: false });
      } else {
        const parts = [
          `${data.games.imported} nuovi giochi`,
          `${data.games.statusChanged} stati aggiornati`,
          `${data.games.wishlistImported} in desiderata`,
          `${data.games.enriched} giochi arricchiti`,
          `${data.plays.imported} partite`,
        ];
        setSyncMsg(data.writeProblem
          ? { text: `${parts.join(", ")}. ${data.writeProblem}`, ok: false }
          : { text: parts.join(", ") + ".", ok: true });
        setLastSync(formatSync(new Date(data.lastSyncAt)));
      }
    } catch {
      setSyncMsg({ text: "Sincronizzazione non riuscita.", ok: false });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-md">
      <div className="card space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>
          BoardGameGeek
        </h2>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Le credenziali vengono usate per importare partite e collezione da BGG e per caricare
          nuove partite. La password è salvata nel database dell&apos;app (protetta dal login dell&apos;app).
        </p>
        <div>
          <Label>Username BGG</Label>
          <input type="text" value={username} onChange={e => setUsername(e.target.value)}
            className="w-full" placeholder="es. MaxSantolo" />
        </div>
        <div>
          <Label>Password BGG</Label>
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full pr-9"
              placeholder={storedPw ? "•••••••• (salvata) — lascia vuoto per non cambiarla" : "••••••••"}
              autoComplete="new-password"
            />
            <button type="button" onClick={() => setShowPw(v => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 btn-ghost p-0.5">
              {showPw
                ? <EyeOff size={14} style={{ color: "var(--text-muted)" }} />
                : <Eye   size={14} style={{ color: "var(--text-muted)" }} />}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 mt-1.5">
            <p className="text-xs flex items-center gap-1.5"
              style={{ color: storedPw ? "var(--success-text)" : "var(--text-muted)" }}>
              {storedPw
                ? <><CheckCircle size={12} /> Password salvata (non viene mai mostrata)</>
                : <><AlertCircle size={12} /> Nessuna password salvata — serve solo per scrivere su BGG</>}
            </p>
            {storedPw && (
              <button type="button" onClick={clearPassword} disabled={saving}
                className="btn-ghost text-xs flex-shrink-0" style={{ color: "var(--danger-text)" }}>
                Rimuovi
              </button>
            )}
          </div>
        </div>

        <div>
          <Label>Cookie di sessione BGG (per scrivere su BGG)</Label>
          <textarea
            value={cookie}
            onChange={e => setCookie(e.target.value)}
            rows={3}
            className="w-full text-sm font-mono resize-none"
            placeholder={storedCookie ? "•••••••• (salvato) — lascia vuoto per non cambiarlo" : "bggusername=…; bggpassword=…; SessionID=…"}
          />
          <p className="text-xs mt-1.5" style={{ color: "var(--text-muted)" }}>
            Il login BGG è bloccato da Cloudflare, quindi per <strong>pubblicare</strong> partite e
            stati su BGG serve incollare qui il cookie di una sessione già loggata: su boardgamegeek.com
            (loggato) apri DevTools (F12) → scheda <strong>Network</strong> → clic su una richiesta a
            boardgamegeek.com → copia il valore dell&apos;header <code>cookie</code> e incollalo qui.
            La lettura (import) funziona comunque senza. Il cookie scade: se le scritture smettono, reincollalo.
          </p>
          <div className="flex items-center justify-between gap-2 mt-1.5">
            <p className="text-xs flex items-center gap-1.5"
              style={{ color: storedCookie ? "var(--success-text)" : "var(--text-muted)" }}>
              {storedCookie
                ? <><CheckCircle size={12} /> Cookie salvato (non viene mai mostrato)</>
                : <><AlertCircle size={12} /> Nessun cookie — le scritture su BGG non sono attive</>}
            </p>
            {storedCookie && (
              <button type="button" onClick={clearCookie} disabled={saving}
                className="btn-ghost text-xs flex-shrink-0" style={{ color: "var(--danger-text)" }}>
                Rimuovi
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="card space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>
          Sincronizzazione
        </h2>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
              Aggiorna all&apos;avvio
            </p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              A ogni apertura dell&apos;app scarica collezione e partite da BGG (max una volta
              ogni 10 minuti).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoSync}
            aria-label="Aggiorna all'avvio"
            onClick={toggleAutoSync}
            className="relative flex-shrink-0 rounded-full transition-colors"
            style={{
              width: 42, height: 24,
              backgroundColor: autoSync ? "var(--accent)" : "var(--bg-input)",
              border: "1px solid var(--border-light)",
            }}
          >
            <span
              className="absolute top-1/2 rounded-full transition-all"
              style={{
                width: 16, height: 16,
                transform: "translateY(-50%)",
                left: autoSync ? 22 : 4,
                backgroundColor: autoSync ? "var(--on-accent)" : "var(--text-muted)",
              }}
            />
          </button>
        </div>

        <div className="flex items-center gap-3 flex-wrap pt-1">
          <button type="button" onClick={syncNow} disabled={syncing}
            className="btn-secondary text-sm flex items-center gap-2">
            {syncing
              ? <><Loader2 size={14} className="animate-spin" /> Sincronizzo…</>
              : <><RefreshCw size={14} /> Sincronizza ora</>}
          </button>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            {lastSync ? `Ultimo aggiornamento: ${lastSync}` : "Mai sincronizzato"}
          </span>
        </div>

        {syncMsg && (
          <div className="flex items-start gap-2 text-sm"
            style={{ color: syncMsg.ok ? "var(--success-text)" : "var(--danger-text)" }}>
            {syncMsg.ok
              ? <CheckCircle size={15} className="flex-shrink-0 mt-0.5" />
              : <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />}
            {syncMsg.text}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2">
          {saving
            ? <><Loader2 size={14} className="animate-spin" /> Salvataggio…</>
            : <><Save size={14} /> Salva impostazioni</>}
        </button>
        {saved && (
          <div className="flex items-center gap-1.5 text-sm" style={{ color: "var(--success-text)" }}>
            <CheckCircle size={14} /> Salvato
          </div>
        )}
        {saveErr && (
          <div className="flex items-center gap-1.5 text-sm" style={{ color: "var(--danger-text)" }}>
            <AlertCircle size={14} /> {saveErr}
          </div>
        )}
      </div>
    </form>
  );
}
