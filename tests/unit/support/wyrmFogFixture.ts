import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import { installFog } from "../../../src/sim/fogSystem";
import { sightTable } from "../../../src/sim/sight";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { sizedStructure, unit } from "./defBuilders";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

const tables = {
  factions: new Map(),
  structures: new Map([["post", sizedStructure("post", 1, 1, 4000)]]),
  units: new Map([
    ["scout", unit("scout", { sight: 3000 })],
    ["wyrm", unit("wyrm", { class: "worm", sight: 20000 })],
  ]),
};

export const SCOUT_RADIUS = 3;
export const POST_RADIUS = 4;
export const NEUTRAL = -1;

type Kind = "scout" | "wyrm" | "post";

export interface WyrmFog {
  readonly sim: Sim;
  readonly add: (kind: Kind, owner: number, x: number, y: number) => number;
}

export function wyrmFog(): WyrmFog {
  const sim = new Sim(createWorld({ width: 40, height: 40, seed: 1, players }));
  const defs = createDefLookup(tables);
  installFog(sim, defs, sightTable(tables));
  const add = (kind: Kind, owner: number, x: number, y: number): number => {
    const entry = kind === "post" ? defs.structure(kind) : defs.unit(kind);
    if (!entry) throw new RangeError(`no def '${kind}'`);
    return spawnEntity(sim.world, {
      def: entry.index,
      kind: kind === "post" ? EntityKind.structure : EntityKind.unit,
      owner,
      x: fromInt(x),
      y: fromInt(y),
      hp: 10,
    });
  };
  return { sim, add };
}
