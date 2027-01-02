export type Raw = Record<string, unknown>;
export type RawList = Raw[];
export interface RawData {
  factions: RawList;
  structures: RawList;
  units: RawList;
  levels: RawList;
  story: RawList;
}

const weapon = {
  damage: 11,
  damageType: "small-arms",
  range: 5000,
  cooldown: 7,
  targets: ["ground"],
};
export const kinds = ["briefing", "debrief-win", "debrief-lose"];

function faction(id: string, color: string, extra: Raw = {}): Raw {
  return {
    id,
    name: `${id} house`,
    description: `${id} description`,
    playStyle: `${id} style`,
    color,
    structures: ["yard", "power", "refinery", "barracks", "turret"],
    units: ["harvester", "trooper"],
    modifiers: { harvest: 1100 },
    ...extra,
  };
}

function structure(id: string, fn: string, cost: number, extra: Raw = {}): Raw {
  return {
    id,
    name: `${id} name`,
    footprint: { w: 2, h: 2 },
    cost,
    buildTime: cost + 1,
    hp: cost + 100,
    armour: "light",
    sight: 4000,
    power: -cost,
    requires: [],
    function: fn,
    produces: [],
    ...extra,
  };
}

export function unit(id: string, cls: string, cost: number, extra: Raw = {}): Raw {
  return {
    id,
    name: `${id} name`,
    class: cls,
    cost,
    buildTime: cost + 2,
    hp: cost + 50,
    armour: "light",
    speed: cost + 3,
    sight: cost + 4000,
    producedBy: ["barracks"],
    ...extra,
  };
}

export const tiles = [
  "rock",
  "rock",
  "sand",
  "sand",
  "rock",
  "sand",
  "sand",
  "glint",
  "sand",
  "sand",
  "glint",
  "glint",
];

const LEGEND_CHARS: Record<string, string> = { sand: ".", rock: "#", glint: "g" };

export function rowsOf(terrain: readonly string[], width: number): string[] {
  const chars = terrain.map((t) => LEGEND_CHARS[t]);
  return Array.from({ length: chars.length / width }, (_, y) =>
    chars.slice(y * width, (y + 1) * width).join(""),
  );
}

export function level(id: string, storyRefs: string[], extra: Raw = {}): Raw {
  return {
    id,
    name: `${id} name`,
    map: { width: 4, height: 3, rows: rowsOf(tiles, 4) },
    playerStart: { x: 0, y: 0 },
    startingSupplies: 1500,
    startingSlabs: [{ x: 0, y: 0, w: 1, h: 1 }],
    startingUnits: {
      player: [{ role: "harvester", count: 1 }],
      enemy: [{ role: "harvester", count: 1 }],
    },
    startingStructures: { player: [], enemy: [] },
    storms: [],
    enemy: {
      faction: "ember",
      start: { x: 3, y: 2 },
      buildOrder: ["power", "turret"],
      waves: [{ tick: 900, units: ["trooper"] }],
    },
    glintFields: [{ x: 3, y: 2, radius: 1, amount: 4000 }],
    wyrms: {
      count: 2,
      spawn: [
        { x: 2, y: 1 },
        { x: 1, y: 1 },
      ],
      params: { warningRange: 12000 },
    },
    winCondition: "destroy-all-enemy-structures",
    loseCondition: "lose-all-player-structures",
    objective: {
      win: "Destroy all enemy structures",
      warnLast: "Keep one structure standing",
      countSeen: "{count} known standing",
      noneSpotted: "none spotted yet",
      noneStanding: "none known standing",
    },
    storyRefs,
    ...extra,
  };
}

export function beat(levelId: string, factionId: string, kind: string): Raw {
  return {
    id: `${levelId}-${factionId}-${kind}`,
    levelId,
    factionId,
    kind,
    title: `${kind} for ${factionId}`,
    paragraphs: [`${levelId} ${factionId} ${kind} text`],
  };
}

function storyFor(levelId: string): RawList {
  return ["ash", "ember"].flatMap((f) => kinds.map((k) => beat(levelId, f, k)));
}

export function validData(): RawData {
  const story = storyFor("dunes");
  return {
    factions: [faction("ash", "#aa0011"), faction("ember", "#22bb33")],
    structures: [
      structure("yard", "yard", 100, { produces: ["harvester", "trooper"] }),
      structure("power", "power", 200, { requires: ["yard"] }),
      structure("refinery", "refinery", 300, {
        requires: ["power"],
        refine: { unloadRate: 10, creditsPerUnit: 2 },
      }),
      structure("barracks", "barracks", 400, { requires: ["yard"], produces: ["trooper"] }),
      structure("turret", "turret", 500, { requires: ["barracks"], weapon }),
    ],
    units: [
      unit("harvester", "harvester", 600, {
        producedBy: ["yard"],
        harvest: { capacity: 700, rate: 3 },
      }),
      unit("trooper", "infantry", 800, { weapon }),
    ],
    levels: [
      level(
        "dunes",
        story.map((b) => b.id as string),
      ),
    ],
    story,
  };
}

export function patch(list: RawList, index: number, changes: Raw): void {
  list[index] = { ...list[index], ...changes };
}
