import { expect } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { patch, rowsOf, validData, type Raw, type RawData } from "./loaderFixtures";

export function messageFor(mutate: (data: RawData) => void): string {
  const data = validData();
  mutate(data);
  try {
    loadGameData(data);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

export function problemsFor(mutate: (data: RawData) => void): string[] {
  return messageFor(mutate).split("\n- ").slice(1);
}

export function expectProblem(mutate: (data: RawData) => void, expected: string): void {
  expect(messageFor(mutate)).toContain(expected);
}

export function patchLevelMap(data: RawData, map: Raw): void {
  const { tiles, ...rest } = map;
  const converted = Array.isArray(tiles)
    ? { ...rest, rows: rowsOf(tiles as string[], map.width as number) }
    : map;
  patch(data.levels, 0, { map: converted });
}
