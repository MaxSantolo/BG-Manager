import {
  House, Library, Truck, HandCoins, Heart, BookOpen, Dice5, Trophy, Sparkles, Swords,
  BarChart3, Users, Package, FileImage, Settings, type LucideIcon,
} from "lucide-react";

/**
 * Le sezioni dell'app, una volta sola: il menu (components/Navigation) e la
 * testata di ogni pagina (components/PageHeader) leggono nome e icona da qui,
 * così la voce di menu e il titolo della pagina non possono divergere.
 */
export const PAGES = {
  "/":            { label: "Home",           icon: House },
  "/collection":  { label: "Collezione",     icon: Library },
  "/preordini":   { label: "Preordini",      icon: Truck },
  "/venduti":     { label: "Venduti",        icon: HandCoins },
  "/wishlist":    { label: "Desiderata",     icon: Heart },
  "/prestiti":    { label: "Prestiti",       icon: BookOpen },
  "/decide":      { label: "Cosa giochiamo", icon: Dice5 },
  "/plays":       { label: "Partite",        icon: Trophy },
  "/mai-giocati": { label: "Mai giocati",    icon: Sparkles },
  "/rivali":      { label: "Rivali",         icon: Swords },
  "/statistics":  { label: "Statistiche",    icon: BarChart3 },
  "/rubrica":     { label: "Rubrica",        icon: Users },
  "/sleeves":     { label: "Bustine",        icon: Package },
  "/report":      { label: "Report partite", icon: FileImage },
  "/settings":    { label: "Impostazioni",   icon: Settings },
} satisfies Record<string, { label: string; icon: LucideIcon }>;

export type PageHref = keyof typeof PAGES;
