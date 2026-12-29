import { z } from "zod";
import {
  FactionDefSchema,
  LevelDefSchema,
  StoryBeatSchema,
  StructureDefSchema,
  UnitDefSchema,
} from "./schema";
import type { GameData, Report } from "./gameData";
import {
  checkFactionRefs,
  checkLevelRefs,
  checkStoryRefs,
  checkStructureRefs,
  checkUnitRefs,
  makeRefs,
} from "./refChecks";
import { expandIssues } from "./issues";
import { checkFactionCapabilities } from "./factionChecks";
import { checkEnemyProducers } from "./enemyProducerChecks";
import { checkLevelMaps } from "./levelChecks";
import { checkStartingStructures } from "./startingStructureChecks";
import { checkStartingUnits } from "./startingUnitChecks";
import { checkStoryCoverage, checkStoryDuplicates } from "./storyChecks";

export type { GameData } from "./gameData";

function formatPath(path: PropertyKey[]): string {
  const text = path.map((part) =>
    typeof part === "number" ? `[${String(part)}]` : `.${String(part)}`,
  );
  return text.join("").replace(/^\./, "");
}

function parseCollection<T>(name: string, schema: z.ZodType<T>, raw: unknown, report: Report): T[] {
  const result = z.array(schema).safeParse(raw);
  if (result.success) return result.data;
  for (const { path, message } of expandIssues(result.error.issues, raw)) {
    report(`${formatPath([name, ...path])}: ${message}`);
  }
  return [];
}

function indexById<T extends { id: string }>(
  name: string,
  items: T[],
  report: Report,
): Map<string, T> {
  const index = new Map<string, T>();
  const firstAt = new Map<string, number>();
  items.forEach((item, i) => {
    const first = firstAt.get(item.id);
    if (first === undefined) {
      index.set(item.id, item);
      firstAt.set(item.id, i);
    } else {
      report(
        `${name}[${String(i)}].id: duplicate id '${item.id}' (first at ${name}[${String(first)}])`,
      );
    }
  });
  return index;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(problems: string[]): never {
  throw new Error(
    `Invalid game data (${String(problems.length)} problems):\n- ${problems.join("\n- ")}`,
  );
}

export function loadGameData(raw: unknown): GameData {
  if (!isRecord(raw)) return fail(["game data: expected an object"]);
  const problems: string[] = [];
  const report: Report = (message) => problems.push(message);
  const factions = parseCollection("factions", FactionDefSchema, raw.factions, report);
  const structures = parseCollection("structures", StructureDefSchema, raw.structures, report);
  const units = parseCollection("units", UnitDefSchema, raw.units, report);
  const levels = parseCollection("levels", LevelDefSchema, raw.levels, report);
  const story = parseCollection("story", StoryBeatSchema, raw.story, report);
  const schemaValid = problems.length === 0;
  const data: GameData = {
    factions: indexById("factions", factions, report),
    structures: indexById("structures", structures, report),
    units: indexById("units", units, report),
    levels: indexById("levels", levels, report),
    story: indexById("story", story, report),
  };
  if (schemaValid) {
    const refs = makeRefs(data, report);
    checkFactionRefs(refs, factions);
    checkStructureRefs(refs, structures);
    checkUnitRefs(refs, units);
    checkLevelRefs(refs, levels);
    checkStoryRefs(refs, story);
    checkFactionCapabilities(data, factions, report);
    checkLevelMaps(levels, report);
    checkEnemyProducers(data, levels, report);
    checkStartingUnits(data, levels, report);
    checkStartingStructures(data, levels, report);
    checkStoryDuplicates(story, report);
    checkStoryCoverage(data, report);
  }
  if (problems.length > 0) return fail(problems);
  return data;
}
