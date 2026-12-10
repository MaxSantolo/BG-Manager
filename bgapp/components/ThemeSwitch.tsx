"use client";

import { Moon, Sun, Monitor, type LucideIcon } from "lucide-react";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "dark", label: "Navy scuro", icon: Moon },
  { value: "light", label: "Chiaro", icon: Sun },
  { value: "system", label: "Sistema", icon: Monitor },
];

/**
 * Applica subito (attributo su <html>: il CSS fa il resto) e salva nel cookie
 * che il layout legge alla prossima richiesta. Lo stato sta in Navigation: la
 * barra laterale e il menu mobile mostrano due copie di questo selettore.
 */
export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${t}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export default function ThemeSwitch({ value, onChange }: { value: Theme; onChange: (t: Theme) => void }) {
  return (
    <div role="group" aria-label="Tema" className="flex gap-0.5 rounded-lg p-0.5"
      style={{ backgroundColor: "var(--bg-input)", border: "1px solid var(--border)" }}>
      {OPTIONS.map((o) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button key={o.value} type="button" aria-pressed={on} title={o.label}
            onClick={() => onChange(o.value)}
            className="tab flex-1 flex items-center justify-center rounded-md py-1.5">
            <Icon size={15} aria-hidden />
            <span className="sr-only">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
