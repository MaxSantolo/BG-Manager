#!/usr/bin/env node
/**
 * Contrasto WCAG dei token di app/globals.css, in ENTRAMBI i temi. Gira dentro
 * `npm run lint`, quindi anche nel build di Vercel: un token cambiato che
 * scende sotto soglia ferma il deploy invece di finire in produzione.
 *
 * Legge i token del blocco :root scritti come light-dark(chiaro, scuro) o come
 * colore unico (#rrggbb). Le velature rgba() non sono testo né bordi: escluse.
 * Le coppie da controllare sono elencate qui sotto, per ruolo. Controlla anche
 * che i colori del marchio (lib/brand.ts: icone, manifest, report) siano
 * ancora i token da cui sono presi.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
const root = css.match(/:root[^{]*\{([\s\S]*?)\n\}/)?.[1];
if (!root) { console.error("check-contrast: blocco :root non trovato in globals.css"); process.exit(1); }

/** Divide sugli argomenti di primo livello (le virgole dentro rgba() restano). */
function topLevelArgs(s) {
  const out = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const tokens = { light: {}, dark: {} };
for (const m of root.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
  const [, name, raw] = m;
  const v = raw.trim();
  if (v.startsWith("light-dark(") && v.endsWith(")")) {
    const [l, d] = topLevelArgs(v.slice("light-dark(".length, -1));
    tokens.light[name] = l; tokens.dark[name] = d;
  } else {
    tokens.light[name] = v; tokens.dark[name] = v;
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const SURFACES = ["bg-base", "bg-card", "bg-elevated", "bg-input"];
const TEXT = ["text-primary", "text-secondary", "text-muted", "accent-text", "danger-text", "warning-text", "success-text"];
const PAIRS = [
  // Testo su ogni superficie: AA testo normale.
  ...TEXT.flatMap((fg) => SURFACES.map((bg) => [fg, bg, 4.5])),
  // Testo sui riempimenti (bottoni, pillole, toast).
  ["on-accent", "accent", 4.5], ["on-danger", "danger", 4.5], ["on-success", "success", 4.5],
  // Componenti (WCAG 1.4.11): il bordo che da solo fa vedere un campo, il riempimento azzurro di switch e selezioni.
  ...SURFACES.map((bg) => ["border-input", bg, 3]),
  ["accent", "bg-card", 3], ["accent", "bg-base", 3],
  // Badge di stato: testo sul proprio fondo, per ogni tinta.
  ...["blue", "amber", "red", "purple", "green", "gray"].map((t) => [`tone-${t}-fg`, `tone-${t}-bg`, 4.5]),
];

const failures = [];
let checked = 0;
for (const mode of ["light", "dark"]) {
  for (const [fg, bg, min] of PAIRS) {
    const a = tokens[mode][fg], b = tokens[mode][bg];
    if (!a || !b) { failures.push(`${mode}: token mancante --${!a ? fg : bg}`); continue; }
    if (!HEX.test(a) || !HEX.test(b)) { failures.push(`${mode}: --${fg} / --${bg} non sono #rrggbb (${a} / ${b})`); continue; }
    const r = ratio(a, b);
    checked++;
    if (r < min) failures.push(`${mode}: --${fg} su --${bg} = ${r.toFixed(2)}:1 (minimo ${min}:1)`);
  }
}

// Marchio: ogni colore di lib/brand.ts è un token di un tema preciso.
const BRAND_TOKENS = {
  navy: ["dark", "bg-card"], deep: ["dark", "bg-base"], tile: ["dark", "bg-elevated"],
  azure: ["dark", "accent"], azureDeep: ["light", "accent"],
};
const brandSrc = readFileSync(fileURLToPath(new URL("../lib/brand.ts", import.meta.url)), "utf8");
for (const [key, [mode, token]] of Object.entries(BRAND_TOKENS)) {
  const v = brandSrc.match(new RegExp(`\\b${key}:\\s*"(#[0-9a-fA-F]{6})"`))?.[1];
  checked++;
  if (!v) failures.push(`brand: BRAND.${key} non trovato in lib/brand.ts`);
  else if (v.toLowerCase() !== (tokens[mode][token] ?? "").toLowerCase())
    failures.push(`brand: BRAND.${key} = ${v}, ma --${token} (${mode}) = ${tokens[mode][token]}`);
}

if (failures.length) {
  console.error(`check-contrast: ${failures.length} problemi\n  ` + failures.join("\n  "));
  process.exit(1);
}
console.log(`check-contrast: ${checked} controlli ok (contrasti in chiaro e scuro, marchio)`);
