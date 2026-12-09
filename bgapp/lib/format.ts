/**
 * How every number reaches the screen, in the whole app: Italian style with the
 * symbol in front ("€10.337,15", "7,6"). One module on purpose — currency used
 * to be written four ways ("€10947", "€35.00", "€10.947,15"), one per page.
 * Display only: form input values and the CSV export keep machine format.
 * Pure module, used by both server and client components.
 */
// useGrouping "always": la regola italiana di Intl non raggruppa le 4 cifre
// ("3199,56"), e accanto a "10.337,15" sembravano due formati diversi.
const MONEY = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const INT = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

/** "€10.337,15" */
export const eur = (n: number) => `€${MONEY.format(n)}`;
/** "€10.947" — for big headline figures, where cents are noise. */
export const eurRound = (n: number) => `€${INT.format(Math.round(n))}`;
/** "+€5,06" / "−€62,00" (segno davanti alla valuta, meno tipografico). */
export const signedEur = (n: number) => `${n >= 0 ? "+" : "−"}€${MONEY.format(Math.abs(n))}`;
/** "1.234" */
export const num = (n: number) => INT.format(n);
/** "7,70" */
export const dec = (n: number, digits = 2) =>
  new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" }).format(n);
