import { z } from "zod";
import {
  FactionDefSchema,
  LevelDefSchema,
  StoryBeatSchema,
  StructureDefSchema,
  UnitDefSchema,
  type FactionDef,
  type LevelDef,
  type StoryBeat,
  type StructureDef,
  type UnitDef,
} from "./schema";

export interface RawGameData {
  factions: unknown;
  structures: unknown;
  units: unknown;
  levels: unknown;
  story: unknown;
}

export interface GameData {
  factions: ReadonlyMap<string, FactionDef>;
  structures: ReadonlyMap<string, StructureDef>;
  units: ReadonlyMap<string, UnitDef>;
  levels: ReadonlyMap<string, LevelDef>;
  story: ReadonlyMap<string, StoryBeat>;
}

type Report = (message: string) => void;
type TiledLevel = LevelDef & { map: { tiles: string[]; width: number; height: number } };

const PRODUCTION_FUNCTIONS = new Set(["barracks", "factory", "airpad"]);
const STORY_KINDS = ["briefing", "debrief-win", "debrief-lose"] as const;

function formatPath(path: PropertyKey[]): string {
  const text = path.map((part) =>
    typeof part === "number" ? `[${String(part)}]` : `.${String(part)}`,
  );
  return text.join("").replace(/^\./, "");
}

function parseCollection<T>(name: string, schema: z.ZodType<T>, raw: unknown, report: Report): T[] {
  const result = z.array(schema).safeParse(raw);
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    report(`${formatPath([name, ...issue.path])}: ${issue.message}`);
  }
  return [];
}

function indexById<T extends { id: string }>(
  name: string,
  items: T[],
  report: Report,
): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) {
    if (index.has(item.id)) report(`${name}: duplicate id '${item.id}'`);
    else index.set(item.id, item);
  }
  return index;
}

type RefCheck = (path: string, ids: readonly string[]) => void;

interface Refs {
  structure: RefCheck;
  unit: RefCheck;
  faction: RefCheck;
  level: RefCheck;
  story: RefCheck;
}

function refCheck(known: ReadonlyMap<string, unknown>, kind: string, report: Report): RefCheck {
  return (path, ids) => {
    for (const id of ids) {
      if (!known.has(id)) report(`${path}: unknown ${kind} '${id}'`);
    }
  };
}

function makeRefs(data: GameData, report: Report): Refs {
  return {
    structure: refCheck(data.structures, "structure", report),
    unit: refCheck(data.units, "unit", report),
    faction: refCheck(data.factions, "faction", report),
    level: refCheck(data.levels, "level", report),
    story: refCheck(data.story, "story beat", report),
  };
}

function checkFactionRefs(refs: Refs, factions: FactionDef[]): void {
  factions.forEach((faction, i) => {
    refs.structure(`factions[${String(i)}].structures`, faction.structures);
    refs.unit(`factions[${String(i)}].units`, faction.units);
  });
}

function checkStructureRefs(refs: Refs, structures: StructureDef[]): void {
  structures.forEach((structure, i) => {
    const path = `structures[${String(i)}]`;
    refs.structure(`${path}.requires`, structure.requires);
    refs.unit(`${path}.produces`, structure.produces);
    if (structure.factionOnly !== undefined)
      refs.faction(`${path}.factionOnly`, [structure.factionOnly]);
  });
}

function checkUnitRefs(refs: Refs, units: UnitDef[]): void {
  units.forEach((unit, i) => {
    refs.structure(`units[${String(i)}].producedBy`, unit.producedBy);
  });
}

function checkEnemyRefs(refs: Refs, level: LevelDef, path: string): void {
  refs.faction(`${path}.enemy.faction`, [level.enemy.faction]);
  refs.structure(`${path}.enemy.buildOrder`, level.enemy.buildOrder);
  level.enemy.waves.forEach((wave, w) => {
    refs.unit(`${path}.enemy.waves[${String(w)}].units`, wave.units);
  });
}

function checkLevelRefs(refs: Refs, levels: LevelDef[]): void {
  levels.forEach((level, i) => {
    const path = `levels[${String(i)}]`;
    checkEnemyRefs(refs, level, path);
    refs.story(`${path}.storyRefs`, level.storyRefs);
  });
}

function checkStoryRefs(refs: Refs, story: StoryBeat[]): void {
  story.forEach((beat, i) => {
    refs.level(`story[${String(i)}].levelId`, [beat.levelId]);
    refs.faction(`story[${String(i)}].factionId`, [beat.factionId]);
  });
}

function hasStructureWhere(
  data: GameData,
  faction: FactionDef,
  test: (structure: StructureDef) => boolean,
): boolean {
  return faction.structures.some((id) => {
    const structure = data.structures.get(id);
    return structure !== undefined && test(structure);
  });
}

function hasHarvester(data: GameData, faction: FactionDef): boolean {
  return faction.units.some((id) => {
    const unit = data.units.get(id);
    return unit?.class === "harvester" && unit.harvest !== undefined;
  });
}

function checkFactionCapabilities(data: GameData, factions: FactionDef[], report: Report): void {
  const needs: [string, (f: FactionDef) => boolean][] = [
    ["build a refinery", (f) => hasStructureWhere(data, f, (s) => s.function === "refinery")],
    [
      "build a production structure",
      (f) => hasStructureWhere(data, f, (s) => PRODUCTION_FUNCTIONS.has(s.function)),
    ],
    ["build a turret", (f) => hasStructureWhere(data, f, (s) => s.function === "turret")],
    ["field a harvester", (f) => hasHarvester(data, f)],
  ];
  factions.forEach((faction, i) => {
    for (const [action, satisfied] of needs) {
      if (!satisfied(faction)) report(`factions[${String(i)}] '${faction.id}': cannot ${action}`);
    }
  });
}

function floodReach(level: TiledLevel): Set<number> {
  const { width, height } = level.map;
  const { x, y } = level.playerStart;
  const reached = new Set<number>([y * width + x]);
  const queue = [[x, y]] as [number, number][];
  for (const [cx, cy] of queue) {
    for (const [nx, ny] of [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ] as [number, number][]) {
      const inside = nx >= 0 && ny >= 0 && nx < width && ny < height;
      if (inside && !reached.has(ny * width + nx)) {
        reached.add(ny * width + nx);
        queue.push([nx, ny]);
      }
    }
  }
  return reached;
}

function fieldReachesGlint(
  level: TiledLevel,
  reached: Set<number>,
  field: LevelDef["glintFields"][number],
): boolean {
  const { width, tiles } = level.map;
  return [...reached].some((index) => {
    const tx = index % width;
    const ty = Math.floor(index / width);
    const near = Math.abs(tx - field.x) <= field.radius && Math.abs(ty - field.y) <= field.radius;
    return near && tiles[index] === "glint";
  });
}

function checkTiledLevel(level: TiledLevel, path: string, report: Report): void {
  const { x, y } = level.playerStart;
  const where = `${path} '${level.id}'`;
  if (x >= level.map.width || y >= level.map.height) {
    report(`${where}: player start (${String(x)},${String(y)}) is outside the map`);
    return;
  }
  if (level.map.tiles[y * level.map.width + x] !== "rock") {
    report(`${where}: player start (${String(x)},${String(y)}) is not rock`);
  }
  const reached = floodReach(level);
  if (!level.glintFields.some((field) => fieldReachesGlint(level, reached, field))) {
    report(`${where}: no reachable glint field`);
  }
}

function checkLevelMaps(levels: LevelDef[], report: Report): void {
  levels.forEach((level, i) => {
    const path = `levels[${String(i)}]`;
    if ("tiles" in level.map) checkTiledLevel(level as TiledLevel, path, report);
    else report(`${path}.map: generator maps are not supported yet`);
  });
}

function hasBeat(beats: StoryBeat[], levelId: string, factionId: string, kind: string): boolean {
  return beats.some((b) => b.levelId === levelId && b.factionId === factionId && b.kind === kind);
}

function checkStoryCoverage(data: GameData, report: Report): void {
  const beats = [...data.story.values()];
  const pairs = [...data.levels.keys()].flatMap((levelId) =>
    [...data.factions.keys()].map((factionId) => ({ levelId, factionId })),
  );
  for (const { levelId, factionId } of pairs) {
    for (const kind of STORY_KINDS) {
      if (!hasBeat(beats, levelId, factionId, kind)) {
        report(`story: level '${levelId}' faction '${factionId}' is missing a ${kind}`);
      }
    }
  }
}

export function loadGameData(raw: RawGameData): GameData {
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
    checkStoryCoverage(data, report);
  }
  if (problems.length > 0) {
    throw new Error(
      `Invalid game data (${String(problems.length)} problems):\n- ${problems.join("\n- ")}`,
    );
  }
  return data;
}
