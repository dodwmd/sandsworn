import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect } from "vitest";

export type TickHashes = Record<string, string>;
type GoldenFile = Record<string, TickHashes>;

const DEFAULT_FILE = resolve(import.meta.dirname, "hashes.json");

function goldenPath(): string {
  return process.env["GOLDEN_FILE"] ?? DEFAULT_FILE;
}

function readGolden(): GoldenFile {
  return JSON.parse(readFileSync(goldenPath(), "utf8")) as GoldenFile;
}

function sortedById(golden: GoldenFile): GoldenFile {
  return Object.fromEntries(Object.entries(golden).sort(([a], [b]) => a.localeCompare(b)));
}

function record(id: string, actual: TickHashes): void {
  const golden = readGolden();
  golden[id] = actual;
  writeFileSync(goldenPath(), `${JSON.stringify(sortedById(golden), null, 2)}\n`);
}

function mismatchMessage(id: string): string {
  return `golden "${id}" differs from tests/golden/hashes.json (tick: hash); if the sim change is intended, run make golden-update and review the diff`;
}

export function atTicks(ticks: readonly number[], hashes: readonly string[]): TickHashes {
  return Object.fromEntries(ticks.map((tick, index) => [String(tick), hashes[index] ?? ""]));
}

export function expectGolden(id: string, actual: TickHashes): void {
  if (process.env["GOLDEN_UPDATE"] === "1") {
    record(id, actual);
    return;
  }
  const expected = readGolden()[id];
  expect(
    expected,
    `golden "${id}" is missing from tests/golden/hashes.json; run make golden-update`,
  ).toBeDefined();
  expect(actual, mismatchMessage(id)).toEqual(expected);
}
