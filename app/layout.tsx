import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope } from "next/font/google";
import { cookies, headers } from "next/headers";
import Script from "next/script";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Sidebar } from "@/components/sidebar";
import { ThemeSync } from "@/components/theme-sync";
import { ToastHost } from "@/components/toast";
import { CollectionPromptHost } from "@/components/collection-prompt";
import { HistoryRestore } from "@/lib/ui/history-restore";
import { parseRailLabels, parseRailPosition, RAIL_COOKIE, RAIL_LABELS_COOKIE } from "@/lib/rail-position";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { I18nProvider } from "@/lib/i18n/client";
import { clientMessagesFor } from "@/lib/i18n/catalog";
import { getLocale, getT } from "@/lib/i18n/server";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz", "SOFT", "WONK"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: "Marquee", description: t("nav.siteDescription") };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Which edge the nav rail sits on, this device's choice (Settings ›
  // Account › Appearance). Rendered here so the first paint already has it;
  // the rail and everything that makes room for it follow data-rail in CSS.
  const cookieStore = await cookies();
  const railPosition = parseRailPosition(cookieStore.get(RAIL_COOKIE)?.value);
  // "Show menu labels", the same way: names beside the rail's icons.
  const railLabels = parseRailLabels(cookieStore.get(RAIL_LABELS_COOKIE)?.value);
  // The account's language, else the browser's (lib/i18n/server.ts). Client
  // Components get it, with just that language's messages, from the
  // provider below.
  const locale = await getLocale();
  // This page's Content-Security-Policy nonce (proxy.ts), for the one script
  // Next.js doesn't put it on by itself.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    // The theme-init script below sets data-theme on <html> before React
    // hydrates, so the attribute never matches the server's HTML by design.
    <html
      lang={locale}
      className={`${fraunces.variable} ${manrope.variable} h-full antialiased`}
      data-rail={railPosition}
      data-rail-labels={railLabels ? "on" : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-full flex bg-bg-0 text-text-primary">
        {/* Sets data-theme before first paint so there's no flash of the
            wrong theme. Plain <script dangerouslySetInnerHTML> only
            executes when the browser's own HTML parser encounters it in the
            initial response — React re-renders (including client-side
            navigations) create DOM nodes via innerHTML/createElement
            instead, which per spec does NOT auto-execute scripts, silently
            breaking this on every navigation after the first. next/script's
            beforeInteractive strategy is Next's own supported mechanism for
            exactly this, guaranteeing it actually runs pre-hydration on
            every load, not just the first. */}
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        <I18nProvider locale={locale} messages={clientMessagesFor(locale)}>
          <ThemeSync />
          <Sidebar />
          {/* .rail-inset (app/globals.css) makes room for the floating nav
              rail on whichever edge it sits; full-bleed artwork like a
              title's backdrop pulls itself back under it (.rail-under). */}
          <div className="rail-inset flex min-h-full min-w-0 flex-1 flex-col">
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </div>
          <ToastHost />
          <CollectionPromptHost />
          {/* Back/Forward return to the reader's place on the page. Its own
              boundary: it reads useSearchParams. */}
          <Suspense fallback={null}>
            <HistoryRestore />
          </Suspense>
        </I18nProvider>
      </body>
    </html>
  );
}
