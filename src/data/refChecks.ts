import type { GameData, Report } from "./gameData";
import type { FactionDef, LevelDef, StoryBeat, StructureDef, UnitDef } from "./schema";

type RefCheck = (path: string, ids: readonly string[]) => void;

export interface Refs {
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

export function makeRefs(data: GameData, report: Report): Refs {
  return {
    structure: refCheck(data.structures, "structure", report),
    unit: refCheck(data.units, "unit", report),
    faction: refCheck(data.factions, "faction", report),
    level: refCheck(data.levels, "level", report),
    story: refCheck(data.story, "story beat", report),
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

function checkEnemyRefs(refs: Refs, level: LevelDef, path: string): void {
  refs.faction(`${path}.enemy.faction`, [level.enemy.faction]);
  refs.structure(`${path}.enemy.buildOrder`, level.enemy.buildOrder);
  level.enemy.waves.forEach((wave, w) => {
    refs.unit(`${path}.enemy.waves[${String(w)}].units`, wave.units);
  });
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
