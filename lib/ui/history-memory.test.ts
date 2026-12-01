import { describe, expect, it } from "vitest";
import { HistoryMemory, withFresh } from "./history-memory";

describe("HistoryMemory scroll positions", () => {
  it("gives back the last position written for a URL", () => {
    const memory = new HistoryMemory();
    memory.rememberScroll("/movies", 1200);
    memory.rememberScroll("/movies", 4200);
    expect(memory.scrollFor("/movies")).toBe(4200);
  });

  it("has nothing for the top or an unseen page", () => {
    const memory = new HistoryMemory();
    memory.rememberScroll("/movies", 0);
    expect(memory.scrollFor("/movies")).toBeUndefined();
    expect(memory.scrollFor("/series")).toBeUndefined();
  });

  it("forgets the least recently written once full", () => {
    const memory = new HistoryMemory(2);
    memory.rememberScroll("/a", 1);
    memory.rememberScroll("/b", 2);
    memory.rememberScroll("/a", 3);
    memory.rememberScroll("/c", 4);
    expect(memory.scrollFor("/b")).toBeUndefined();
    expect(memory.scrollFor("/a")).toBe(3);
    expect(memory.scrollFor("/c")).toBe(4);
  });
});

describe("HistoryMemory lists", () => {
  it("hands a list back when Back/Forward returns to its page", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", { count: 380 });
    memory.traversed("/movies");
    expect(memory.peekList("/movies", "results")).toEqual({ count: 380 });
  });

  it("keeps it from a fresh visit", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", { count: 380 });
    expect(memory.peekList("/movies", "results")).toBeUndefined();
  });

  it("hands it back once: a later visit to the same URL starts over", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", { count: 380 });
    memory.traversed("/movies");
    // Peeking is repeatable (a render can be redone)…
    expect(memory.peekList("/movies", "results")).toEqual({ count: 380 });
    expect(memory.peekList("/movies", "results")).toEqual({ count: 380 });
    // …until the list mounts.
    memory.claimList("/movies", "results");
    expect(memory.peekList("/movies", "results")).toBeUndefined();
  });

  it("lets each list on the page take its own", () => {
    const memory = new HistoryMemory();
    memory.saveList("/search?q=x", "a", 1);
    memory.saveList("/search?q=x", "b", 2);
    memory.traversed("/search?q=x");
    memory.claimList("/search?q=x", "a");
    expect(memory.peekList("/search?q=x", "b")).toBe(2);
  });

  it("only counts for the page Back/Forward arrived at", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", 1);
    memory.traversed("/title/movie/1");
    expect(memory.peekList("/movies", "results")).toBeUndefined();
  });

  it("drops the traversal once the app renders somewhere else", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", 1);
    memory.traversed("/movies");
    memory.rendered("/movies");
    expect(memory.peekList("/movies", "results")).toBe(1);
    // A link onward, then one back to /movies: a fresh visit.
    memory.rendered("/title/movie/1");
    memory.rendered("/movies");
    expect(memory.peekList("/movies", "results")).toBeUndefined();
  });

  it("tells URLs that differ only in their query apart", () => {
    const memory = new HistoryMemory();
    memory.saveList("/movies", "results", "all");
    memory.saveList("/movies?genre=27", "results", "horror");
    memory.traversed("/movies?genre=27");
    expect(memory.peekList("/movies?genre=27", "results")).toBe("horror");
  });

  it("forgets the least recently saved list once full", () => {
    const memory = new HistoryMemory(100, 1);
    memory.saveList("/a", "results", 1);
    memory.saveList("/b", "results", 2);
    memory.traversed("/a");
    expect(memory.peekList("/a", "results")).toBeUndefined();
  });
});

describe("withFresh", () => {
  const key = (item: { id: number }) => String(item.id);

  it("keeps the remembered order and swaps in the fresh copies", () => {
    const remembered = [
      { id: 1, status: "old" },
      { id: 2, status: "old" },
      { id: 3, status: "old" },
    ];
    const fresh = [
      { id: 2, status: "requested" },
      { id: 1, status: "old" },
    ];
    expect(withFresh(remembered, fresh, key)).toEqual([
      { id: 1, status: "old" },
      { id: 2, status: "requested" },
      { id: 3, status: "old" },
    ]);
  });

  it("doesn't add fresh cards the reader never saw", () => {
    expect(withFresh([{ id: 1 }], [{ id: 9 }], key)).toEqual([{ id: 1 }]);
  });
});
