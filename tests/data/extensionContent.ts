import type { Raw } from "./loaderFixtures";

export const NEW_FACTION = "cinder";
export const NEW_LEVEL = "level-02";
export const LATE_LEVEL = "level-03";
export const WAVE_TICK = 600;
export const LATE_WAVE_TICK = 1200;
export const NEW_STRUCTURE = "cinder-forge-hall";
export const NEW_UNIT = "cinder-ember-lancer";
export const NEW_UNIT_DAMAGE = 40;
const PLAYER_SLAB = { x: 3, y: 21, w: 10, h: 10 };
const ENEMY_SLAB = { x: 20, y: 1, w: 10, h: 10 };
export const ALL_FACTIONS = ["meridian", "tessarine", NEW_FACTION];
const SIZE = 32;
const STORY_KINDS = ["briefing", "debrief-win", "debrief-lose"];

export interface RawContent {
  factions: Raw[];
  structures: Raw[];
  units: Raw[];
  levels: Raw[];
  story: Raw[];
}

function onSlab(slab: typeof PLAYER_SLAB, x: number, y: number): boolean {
  return x >= slab.x && x < slab.x + slab.w && y >= slab.y && y < slab.y + slab.h;
}

function tileChar(x: number, y: number): string {
  if (onSlab(PLAYER_SLAB, x, y) || onSlab(ENEMY_SLAB, x, y)) return "#";
  return x === 16 && y === 16 ? "g" : ".";
}

function mapRows(): string[] {
  return Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => tileChar(x, y)).join(""),
  );
}

const newUnit: Raw = {
  id: NEW_UNIT,
  name: "Ember Lancer",
  class: "infantry",
  cost: 150,
  buildTime: 100,
  hp: 120,
  armour: "light",
  speed: 70,
  sight: 6000,
  weapon: {
    damage: NEW_UNIT_DAMAGE,
    damageType: "small-arms",
    range: 5000,
    cooldown: 10,
    targets: ["ground", "structure"],
  },
  producedBy: [NEW_STRUCTURE],
  mesh: "infantry",
};

const newStructure: Raw = {
  id: NEW_STRUCTURE,
  name: "Forge Hall",
  footprint: { w: 2, h: 2 },
  cost: 200,
  buildTime: 100,
  hp: 900,
  armour: "fortified",
  sight: 4000,
  power: -20,
  requires: ["power"],
  function: "barracks",
  produces: [NEW_UNIT],
  factionOnly: NEW_FACTION,
  mesh: "barracks",
};

const newFaction: Raw = {
  id: NEW_FACTION,
  name: "The Cinder Pact",
  description: "A test house added by data alone.",
  playStyle: "Forge-led infantry.",
  color: "#cc3311",
  structures: ["yard", "power", "refinery", "barracks", "factory", "emplacement", NEW_STRUCTURE],
  units: ["infantry", "scout-buggy", "harvester", NEW_UNIT],
  modifiers: {
    buildSpeed: 1000,
    harvestRate: 1000,
    unitSpeed: 1000,
    unitCost: 1000,
    unitHealth: 1000,
  },
};

function beatsFor(levelId: string, factionId: string): Raw[] {
  return STORY_KINDS.map((kind) => ({
    id: `${levelId}-${factionId}-${kind}`,
    levelId,
    factionId,
    kind,
    title: `${kind} ${levelId} ${factionId}`,
    speaker: "Test Voice",
    paragraphs: [`${levelId} ${factionId} ${kind}.`],
  }));
}

function storyRefs(levelId: string, factionIds: string[]): string[] {
  return factionIds.flatMap((f) => beatsFor(levelId, f).map((b) => b.id as string));
}

function ashFlatsLevel(id: string, waveTick: number): Raw {
  return {
    id,
    name: "Ash Flats",
    map: { width: SIZE, height: SIZE, rows: mapRows() },
    playerStart: { x: 8, y: 26 },
    startingSupplies: 3000,
    startingSlabs: [PLAYER_SLAB, ENEMY_SLAB],
    startingUnits: {
      player: [{ role: "harvester", count: 1 }],
      enemy: [
        { role: "harvester", count: 1 },
        { role: "trooper", count: 1 },
      ],
    },
    startingStructures: {
      player: [{ structure: "power", x: 5, y: 23 }],
      enemy: [{ structure: "power", x: 22, y: 3 }],
    },
    storms: [
      {
        warnTicks: 100,
        startTick: 400,
        durationTicks: 120,
        dir: 45,
        speed: 200,
        width: 6,
        damage: 1,
      },
    ],
    enemy: {
      faction: NEW_FACTION,
      start: { x: 25, y: 6 },
      buildOrder: ["refinery", NEW_STRUCTURE],
      waves: [{ tick: waveTick, units: [NEW_UNIT, NEW_UNIT] }],
    },
    glintFields: [{ x: 16, y: 16, radius: 2, amount: 3000 }],
    wyrms: { count: 1, spawn: [{ x: 14, y: 14 }], params: { warningRange: 8000 } },
    winCondition: "destroy-all-enemy-structures",
    loseCondition: "lose-all-player-structures",
    objective: {
      win: "Destroy all enemy structures",
      warnLast: "Keep one structure standing",
      countSeen: "{count} known standing",
      noneSpotted: "none spotted yet",
      noneStanding: "none known standing",
    },
    storyRefs: storyRefs(id, ALL_FACTIONS),
  };
}

export function extendedContent(bundled: unknown): RawContent {
  const base = structuredClone(bundled) as RawContent;
  const [firstLevel] = base.levels;
  const firstRefs = (firstLevel.storyRefs as string[]).concat(storyRefs("level-01", [NEW_FACTION]));
  const pinnedEnemy = { ...(firstLevel.enemy as Raw), faction: "tessarine" };
  return {
    factions: [...base.factions, newFaction],
    structures: [...base.structures, newStructure],
    units: [...base.units, newUnit],
    levels: [
      { ...firstLevel, enemy: pinnedEnemy, storyRefs: firstRefs },
      ashFlatsLevel(NEW_LEVEL, WAVE_TICK),
      ashFlatsLevel(LATE_LEVEL, LATE_WAVE_TICK),
    ],
    story: [
      ...base.story,
      ...beatsFor("level-01", NEW_FACTION),
      ...[NEW_LEVEL, LATE_LEVEL].flatMap((id) => ALL_FACTIONS.flatMap((f) => beatsFor(id, f))),
    ],
  };
}
