"use client";

import { usePathname } from "next/navigation";
import Navigation from "./Navigation";
import type { Theme } from "@/lib/theme";

export default function NavigationGuard({ theme }: { theme: Theme }) {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  return <Navigation theme={theme} />;
}
