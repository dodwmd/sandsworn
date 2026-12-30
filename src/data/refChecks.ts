import type { GameData, Report } from "./gameData";
import { oppositeNeedsOneOther } from "./enemyPlan";
import {
  OPPOSITE_FACTION,
  type FactionDef,
  type LevelDef,
  type StoryBeat,
  type StructureDef,
  type UnitDef,
} from "./schema";

type RefCheck = (path: string, ids: readonly string[]) => void;

export interface Refs {
  structure: RefCheck;
  unit: RefCheck;
  faction: RefCheck;
  level: RefCheck;
  story: RefCheck;
  factionIds: string[];
  report: Report;
}

function refCheck(known: ReadonlyMap<string, unknown>, kind: string, report: Report): RefCheck {
  return (path, ids) => {
    for (const id of ids) {
      if (!known.has(id)) report(`${path}: unknown ${kind} '${id}'`);
    }
  };
}

export function makeRefs(data: GameData, report: Report): Refs {
  return {
    structure: refCheck(data.structures, "structure", report),
    unit: refCheck(data.units, "unit", report),
    faction: refCheck(data.factions, "faction", report),
    level: refCheck(data.levels, "level", report),
    story: refCheck(data.story, "story beat", report),
    factionIds: [...data.factions.keys()],
    report,
  };
}

export function checkFactionRefs(refs: Refs, factions: FactionDef[]): void {
  factions.forEach((faction, i) => {
    refs.structure(`factions[${String(i)}].structures`, faction.structures);
    refs.unit(`factions[${String(i)}].units`, faction.units);
  });
}

export function checkStructureRefs(refs: Refs, structures: StructureDef[]): void {
  structures.forEach((structure, i) => {
    const path = `structures[${String(i)}]`;
    refs.structure(`${path}.requires`, structure.requires);
    refs.unit(`${path}.produces`, structure.produces);
    if (structure.factionOnly !== undefined)
      refs.faction(`${path}.factionOnly`, [structure.factionOnly]);
  });
}

export function checkUnitRefs(refs: Refs, units: UnitDef[]): void {
  units.forEach((unit, i) => {
    refs.structure(`units[${String(i)}].producedBy`, unit.producedBy);
  });
}

type IdLists = LevelDef["enemy"]["buildOrder"];

interface IdListSpec {
  path: string;
  check: RefCheck;
  required: readonly string[];
}

function checkIdLists(refs: Refs, lists: IdLists, spec: IdListSpec): void {
  const { path, check, required } = spec;
  if (Array.isArray(lists)) {
    check(path, lists);
    return;
  }
  for (const [faction, ids] of Object.entries(lists)) {
    refs.faction(`${path}.${faction}`, [faction]);
    check(`${path}.${faction}`, ids);
  }
  for (const faction of required) {
    if (!Object.hasOwn(lists, faction)) refs.report(`${path}: no entry for faction '${faction}'`);
  }
}

function checkRestraintRefs(
  refs: Refs,
  level: LevelDef,
  scope: { path: string; required: readonly string[] },
): void {
  const { probe, defence } = level.enemy.restraint ?? {};
  if (probe !== undefined) {
    const path = `${scope.path}.enemy.restraint.probe.units`;
    checkIdLists(refs, probe.units, { path, check: refs.unit, required: scope.required });
  }
  if (defence !== undefined) {
    refs.structure(`${scope.path}.enemy.restraint.defence.structure`, [defence.structure]);
  }
}

function checkEnemyRefs(refs: Refs, level: LevelDef, path: string): void {
  const { faction, buildOrder, waves, surplus } = level.enemy;
  const required = faction === OPPOSITE_FACTION ? refs.factionIds : [faction];
  if (faction !== OPPOSITE_FACTION) refs.faction(`${path}.enemy.faction`, [faction]);
  else if (refs.factionIds.length !== 2) {
    refs.report(`${path}.enemy.faction: ${oppositeNeedsOneOther(refs.factionIds.length - 1)}`);
  }
  checkIdLists(refs, buildOrder, {
    path: `${path}.enemy.buildOrder`,
    check: refs.structure,
    required,
  });
  waves.forEach((wave, w) => {
    const wavePath = `${path}.enemy.waves[${String(w)}].units`;
    checkIdLists(refs, wave.units, { path: wavePath, check: refs.unit, required });
  });
  if (surplus !== undefined) {
    const surplusPath = `${path}.enemy.surplus.units`;
    checkIdLists(refs, surplus.units, { path: surplusPath, check: refs.unit, required });
  }
  checkRestraintRefs(refs, level, { path, required });
}

export function checkLevelRefs(refs: Refs, levels: LevelDef[]): void {
  levels.forEach((level, i) => {
    const path = `levels[${String(i)}]`;
    checkEnemyRefs(refs, level, path);
    refs.story(`${path}.storyRefs`, level.storyRefs);
  });
}

export function checkStoryRefs(refs: Refs, story: StoryBeat[]): void {
  story.forEach((beat, i) => {
    refs.level(`story[${String(i)}].levelId`, [beat.levelId]);
    refs.faction(`story[${String(i)}].factionId`, [beat.factionId]);
  });
}
