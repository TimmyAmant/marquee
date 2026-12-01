"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { HistoryMemory } from "@/lib/ui/history-memory";

/**
 * Back and Forward put the reader where they were on the page, even when
 * Next.js refetches it on the way back (after any Server Function that
 * revalidated, like Request or Favorite: app/loading.tsx shows first and the
 * browser's own restoration lands on that skeleton, at the top) and even far
 * down a list that grew as they scrolled (with useRestoredList and
 * useRememberedList, so the list is that long again).
 *
 * Positions are written as the reader scrolls. On popstate the page's last
 * one is held, re-applied as the page fills back in, until the page is long
 * enough to reach it and has settled; or the reader scrolls or taps, which
 * hands the page back to them at once.
 */

const memory = new HistoryMemory();

function currentUrl(): string {
  return location.pathname + location.search;
}

/** Once the page reaches the position, how long to keep holding it against
 * late layout (fonts, a shelf above the list). */
const SETTLE_MS = 400;
/** A page that never gets long enough again (its list came back shorter)
 * stays wherever it got to. */
const GIVE_UP_MS = 10_000;
/** The reader taking over: the page is theirs again. */
const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

type Hold = {
  url: string;
  y: number;
  reachedAt: number | null;
  giveUpAt: number;
  observer: ResizeObserver;
  timer: number;
};

let hold: Hold | null = null;
/** The URL HistoryRestore last rendered: until it matches, the page on
 * screen is still the one being left. */
let renderedUrl = "";

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    const url = currentUrl();
    memory.traversed(url);
    release();
    // A #fragment is the browser's to scroll to.
    const y = location.hash ? undefined : memory.scrollFor(url);
    if (y !== undefined) holdAt(url, y);
  });
  window.addEventListener(
    "scroll",
    () => {
      // While holding, a scroll is ours, the browser's or the page filling
      // in, never the reader's: writing it would lose the position held.
      if (!hold) memory.rememberScroll(currentUrl(), window.scrollY);
    },
    { passive: true },
  );
}

function holdAt(url: string, y: number) {
  const observer = new ResizeObserver(apply);
  observer.observe(document.body);
  hold = {
    url,
    y,
    reachedAt: null,
    giveUpAt: performance.now() + GIVE_UP_MS,
    observer,
    timer: window.setInterval(apply, 100),
  };
  for (const type of READER_INPUT) window.addEventListener(type, release, { capture: true, passive: true });
  apply();
}

/** Scrolls to the held position as far as the page allows yet. Runs on
 * every resize of the page (before it paints) and on a short timer. */
function apply() {
  const current = hold;
  if (!current) return;
  const now = performance.now();
  if (currentUrl() !== current.url || now > current.giveUpAt) {
    release();
    return;
  }
  // Nothing to scroll yet: the page being left is still up, or the
  // returning page's loading.tsx stands in for it.
  if (renderedUrl !== current.url || document.querySelector("[data-route-loading]")) return;
  const room = document.documentElement.scrollHeight - window.innerHeight;
  if (Math.abs(window.scrollY - Math.min(current.y, room)) > 1) window.scrollTo(0, current.y);
  if (room >= current.y - 1) {
    current.reachedAt ??= now;
    if (now - current.reachedAt >= SETTLE_MS) release();
  }
}

function release() {
  const current = hold;
  if (!current) return;
  hold = null;
  current.observer.disconnect();
  window.clearInterval(current.timer);
  for (const type of READER_INPUT) window.removeEventListener(type, release, { capture: true });
  // Where it ended up is where the page is now (short of the held position
  // if the list came back shorter).
  if (currentUrl() === current.url) memory.rememberScroll(current.url, window.scrollY);
}

/** Mounted once, in the root layout: tells the restoring when the URL's page
 * has rendered, and a fresh visit from a return. */
export function HistoryRestore() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useLayoutEffect(() => {
    // location, not the hooks' values: it's what popstate and the scroll
    // handler key by, encoded the same way.
    const url = currentUrl();
    renderedUrl = url;
    memory.rendered(url);
    apply();
    // Where the page starts (the top, or where router.replace kept it),
    // once Next.js has put it there: a reader who never scrolls sends no
    // scroll event, and Back would otherwise go to an older visit's place.
    const frame = requestAnimationFrame(() => {
      if (!hold && currentUrl() === url) memory.rememberScroll(url, window.scrollY);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, searchParams]);
  return null;
}

/**
 * A growing list's state as the reader left it, when Back/Forward has just
 * brought its page back; undefined on a fresh visit. Use it for the list's
 * initial state, so the page is as long as it was and HistoryRestore can
 * scroll back into it. `id` tells apart lists on one page.
 */
export function useRestoredList<T>(id: string): T | undefined {
  // Read once, while rendering: the server and the first (hydrating) render
  // of a page load never have one, so this can't mismatch.
  const [restored] = useState(() => (typeof window === "undefined" ? undefined : memory.peekList<T>(currentUrl(), id)));
  useLayoutEffect(() => {
    memory.claimList(currentUrl(), id);
  }, [id]);
  return restored;
}

/** Keeps what `snapshot` returns when the list unmounts (the reader moving
 * on), for useRestoredList on the way back. */
export function useRememberedList<T>(id: string, snapshot: () => T): void {
  const latest = useRef({ snapshot, url: "" });
  useLayoutEffect(() => {
    // The URL it last rendered at, not the one at unmount: by then the
    // address bar is on the next page. Not just the one it mounted at
    // either: a filter can router.replace the query underneath it.
    latest.current = { snapshot, url: currentUrl() };
  });
  useLayoutEffect(() => {
    return () => memory.saveList(latest.current.url, id, latest.current.snapshot());
  }, [id]);
}
