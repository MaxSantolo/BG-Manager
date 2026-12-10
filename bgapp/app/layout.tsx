import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import NavigationGuard from "@/components/NavigationGuard";
import AutoSync from "@/components/AutoSync";
import { ToastProvider } from "@/components/Toast";
import { StatusProvider } from "@/components/StatusProvider";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { BRAND } from "@/lib/brand";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BG Manager — Collezione Giochi da Tavolo",
  description: "Gestisci la tua collezione di giochi da tavolo",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BG Manager",
  },
};

export const viewport: Viewport = {
  // Uguale in tutti i temi: la barra in alto (.chrome) è navy anche nel chiaro.
  themeColor: BRAND.navy,
  // Required by the black-translucent status bar: without cover the web app
  // still renders under the Dynamic Island but env(safe-area-inset-*) is 0,
  // so there is no way to pad the chrome back out from under it.
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Leggere il cookie rende dinamico il layout: lo erano già tutte le pagine
  // dietro il login; /login perde il prerender statico, che non serviva.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="it" data-theme={theme} className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen flex flex-col lg:flex-row">
        <ToastProvider>
          <StatusProvider>
            <NavigationGuard theme={theme} />
            <AutoSync />
            <main className="safe-bottom flex-1 min-w-0 max-w-screen-2xl mx-auto w-full px-4 lg:px-8 py-6">
              {children}
            </main>
          </StatusProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
