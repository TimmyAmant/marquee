/**
 * What a page leaves behind for when Back or Forward brings the reader to it
 * again: how far down it was scrolled, and what its growing lists (infinite
 * scroll, chunked catalogs) had loaded by then.
 *
 * Next.js unmounts a page on the way out, so a list comes back with only its
 * first page, too short to scroll back into. And once a Server Function has
 * revalidated something (requesting a title, favoriting one), Back refetches
 * the page behind app/loading.tsx, so the browser's own scroll restoration
 * lands on that short skeleton: the top. Plain bookkeeping, no DOM;
 * lib/ui/history-restore.tsx wires it to the window.
 */

/** Scroll positions kept, by URL: far more than anyone walks back through. */
export const REMEMBERED_POSITIONS = 100;

/** Lists kept: each holds every card it had loaded, so fewer of these. */
export const REMEMBERED_LISTS = 10;

export class HistoryMemory {
  private readonly scroll = new Map<string, number>();
  private readonly lists = new Map<string, unknown>();
  /** The page Back/Forward last arrived at, and which of its lists have
   * already taken their remembered state back. */
  private traversal: { url: string; claimed: Set<string> } | null = null;

  constructor(
    private readonly positionLimit = REMEMBERED_POSITIONS,
    private readonly listLimit = REMEMBERED_LISTS,
  ) {}

  /** popstate: Back or Forward arrived at `url`. */
  traversed(url: string): void {
    this.traversal = { url, claimed: new Set() };
  }

  /** The app rendered `url`. Unless that's the page Back/Forward arrived
   * at, it came from a link or router.push/replace: a fresh visit, which
   * starts its lists over. */
  rendered(url: string): void {
    if (this.traversal && this.traversal.url !== url) this.traversal = null;
  }

  rememberScroll(url: string, y: number): void {
    remember(this.scroll, url, y, this.positionLimit);
  }

  /** Where to scroll `url` back to on Back/Forward; nothing for the top. */
  scrollFor(url: string): number | undefined {
    const y = this.scroll.get(url);
    return y !== undefined && y > 0 ? y : undefined;
  }

  saveList(url: string, id: string, state: unknown): void {
    remember(this.lists, listKey(url, id), state, this.listLimit);
  }

  /** A list's remembered state, when Back/Forward has just brought its page
   * back and the list hasn't taken it yet. Doesn't take it: a render can be
   * thrown away and redone, so claimList does that once the list mounts. */
  peekList<T>(url: string, id: string): T | undefined {
    const traversal = this.traversal;
    if (!traversal || traversal.url !== url || traversal.claimed.has(id)) return undefined;
    return this.lists.get(listKey(url, id)) as T | undefined;
  }

  /** The list on `url` has mounted: any later visit starts it over. */
  claimList(url: string, id: string): void {
    if (this.traversal?.url === url) this.traversal.claimed.add(id);
  }
}

function listKey(url: string, id: string): string {
  return `${url}\n${id}`;
}

/** Map.set that keeps only the `limit` most recently written keys. */
function remember<V>(map: Map<string, V>, key: string, value: V, limit: number): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldest = map.keys().next();
    if (!oldest.done) map.delete(oldest.value);
  }
}

/** A remembered list, in the order the reader last saw it, with whatever the
 * server just sent for its first page swapped in by key, so those cards show
 * their current status (a title requested on the way out, say). */
export function withFresh<T>(remembered: readonly T[], fresh: readonly T[], keyOf: (item: T) => string): T[] {
  const latest = new Map(fresh.map((item) => [keyOf(item), item]));
  return remembered.map((item) => latest.get(keyOf(item)) ?? item);
}
