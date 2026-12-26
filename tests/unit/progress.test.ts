// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearProgress,
  isRecord,
  loadProgress,
  markLevelComplete,
  saveProgress,
  type CampaignProgress,
} from "../../src/game/progress";

const KEY = "sandsworn.progress.v1";

class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const throwingStorage = {
  getItem: (): string | null => {
    throw new Error("get denied");
  },
  setItem: (): void => {
    throw new Error("quota");
  },
  removeItem: (): void => {
    throw new Error("remove denied");
  },
};

const empty: CampaignProgress = { version: 1, completedLevels: {}, lastFaction: null };
const sample: CampaignProgress = {
  version: 1,
  completedLevels: { "level-7": ["house-x", "house-y"], "level-9": ["house-z"] },
  lastFaction: "house-y",
};

function storageWith(raw: string): MemoryStorage {
  const storage = new MemoryStorage();
  storage.setItem(KEY, raw);
  return storage;
}

describe("loadProgress", () => {
  it("returns empty default when key is missing", () => {
    expect(loadProgress(new MemoryStorage())).toEqual(empty);
  });

  it("returns a fresh default object each time", () => {
    const first = loadProgress(new MemoryStorage());
    first.completedLevels.x = ["y"];
    expect(loadProgress(new MemoryStorage())).toEqual(empty);
  });

  it("reads the stored value under the versioned key", () => {
    expect(loadProgress(storageWith(JSON.stringify(sample)))).toEqual(sample);
  });

  it("accepts a null lastFaction alongside completed levels", () => {
    const stored: CampaignProgress = { ...sample, lastFaction: null };
    expect(loadProgress(storageWith(JSON.stringify(stored)))).toEqual(stored);
  });

  it("ignores data stored under other keys", () => {
    const storage = new MemoryStorage();
    storage.setItem("sandsworn.progress", JSON.stringify(sample));
    storage.setItem("sandsworn.progress.v2", JSON.stringify(sample));
    expect(loadProgress(storage)).toEqual(empty);
  });

  it.each([
    ["corrupt json", "{not json"],
    ["empty string", ""],
    ["json null", "null"],
    ["json array", "[]"],
    ["json string", '"text"'],
    ["wrong version", JSON.stringify({ ...sample, version: 2 })],
    ["missing version", JSON.stringify({ completedLevels: {}, lastFaction: null })],
    ["missing completedLevels", JSON.stringify({ version: 1, lastFaction: null })],
    ["missing lastFaction", JSON.stringify({ version: 1, completedLevels: {} })],
    ["completedLevels is array", JSON.stringify({ ...sample, completedLevels: [] })],
    ["completedLevels is null", JSON.stringify({ ...sample, completedLevels: null })],
    ["non-array level entry", JSON.stringify({ ...sample, completedLevels: { a: "b" } })],
    ["non-string faction entry", JSON.stringify({ ...sample, completedLevels: { a: ["b", 3] } })],
    ["numeric lastFaction", JSON.stringify({ ...sample, lastFaction: 5 })],
  ])("returns default for %s", (_name, raw) => {
    expect(loadProgress(storageWith(raw))).toEqual(empty);
  });

  it("returns default instead of throwing when storage throws on get", () => {
    expect(loadProgress(throwingStorage)).toEqual(empty);
  });

  it("drops unknown extra keys", () => {
    const raw = JSON.stringify({ ...sample, extra: 1 });
    expect(loadProgress(storageWith(raw))).toStrictEqual(sample);
  });

  it("defaults to globalThis.localStorage", () => {
    localStorage.setItem(KEY, JSON.stringify(sample));
    expect(loadProgress()).toEqual(sample);
    localStorage.clear();
  });
});

describe("saveProgress", () => {
  it("writes JSON under the versioned key and returns true", () => {
    const storage = new MemoryStorage();
    expect(saveProgress(sample, storage)).toBe(true);
    expect(JSON.parse(storage.data.get(KEY) ?? "null")).toEqual(sample);
    expect([...storage.data.keys()]).toEqual([KEY]);
  });

  it("returns false and does not throw when storage throws on set", () => {
    expect(saveProgress(sample, throwingStorage)).toBe(false);
  });

  it("defaults to globalThis.localStorage", () => {
    expect(saveProgress(sample)).toBe(true);
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(sample));
    localStorage.clear();
  });

  it("round-trips level completion for two factions", () => {
    const storage = new MemoryStorage();
    const progress = markLevelComplete(markLevelComplete(empty, "1", "house-p"), "1", "house-q");
    saveProgress(progress, storage);
    expect(loadProgress(storage)).toEqual(progress);
    expect(progress.completedLevels).toEqual({ "1": ["house-p", "house-q"] });
  });
});

describe("clearProgress", () => {
  it("removes the stored value", () => {
    const storage = storageWith(JSON.stringify(sample));
    clearProgress(storage);
    expect(storage.data.size).toBe(0);
    expect(loadProgress(storage)).toEqual(empty);
  });

  it("returns true on success and false when storage throws", () => {
    expect(clearProgress(new MemoryStorage())).toBe(true);
    expect(clearProgress(throwingStorage)).toBe(false);
  });

  it("defaults to globalThis.localStorage", () => {
    localStorage.setItem(KEY, "x");
    expect(clearProgress()).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe("isRecord", () => {
  it.each([
    [{}, true],
    [{ a: 1 }, true],
    [null, false],
    [[], false],
    ["text", false],
    [5, false],
    [undefined, false],
  ])("classifies %j as %s", (value, expected) => {
    expect(isRecord(value)).toBe(expected);
  });
});

describe("blocked localStorage", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("SecurityError");
      },
    });
  });

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
  });

  it("load returns the default, save and clear return false", () => {
    expect(loadProgress()).toEqual(empty);
    expect(saveProgress(sample)).toBe(false);
    expect(clearProgress()).toBe(false);
  });
});

describe("markLevelComplete", () => {
  it("adds the faction to a new level and records it as last faction", () => {
    expect(markLevelComplete(empty, "level-3", "house-m")).toEqual({
      version: 1,
      completedLevels: { "level-3": ["house-m"] },
      lastFaction: "house-m",
    });
  });

  it("appends in insertion order without reordering", () => {
    const next = markLevelComplete(sample, "level-7", "house-a");
    expect(next.completedLevels["level-7"]).toEqual(["house-x", "house-y", "house-a"]);
    expect(next.completedLevels["level-9"]).toEqual(["house-z"]);
  });

  it("is idempotent for the same level and faction", () => {
    const once = markLevelComplete(sample, "level-7", "house-x");
    const twice = markLevelComplete(once, "level-7", "house-x");
    expect(twice.completedLevels).toEqual(sample.completedLevels);
    expect(twice).toEqual(once);
  });

  it("keeps same faction separate across levels", () => {
    const next = markLevelComplete(sample, "level-9", "house-x");
    expect(next.completedLevels["level-9"]).toEqual(["house-z", "house-x"]);
    expect(next.completedLevels["level-7"]).toEqual(["house-x", "house-y"]);
  });

  it("does not mutate its input and returns a new object", () => {
    const input = structuredClone(sample);
    const next = markLevelComplete(input, "level-7", "house-a");
    expect(input).toEqual(sample);
    expect(next).not.toBe(input);
    expect(next.completedLevels).not.toBe(input.completedLevels);
    expect(next.completedLevels["level-7"]).not.toBe(input.completedLevels["level-7"]);
  });

  it("returns a new object even when nothing changes", () => {
    expect(markLevelComplete(sample, "level-7", "house-x")).not.toBe(sample);
  });
});
