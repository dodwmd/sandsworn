import { describe, expect, it } from "vitest";
import { centreOf, gapSquared } from "../../src/sim/combatReach";
import { combatTable } from "../../src/sim/combatTable";
import { EntityKind } from "../../src/sim/defs";
import { ONE } from "../../src/sim/fixed";
import { SpatialHash } from "../../src/sim/spatial";
import { candidatesInReach, indexTarget } from "../../src/sim/targetSearch";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";
import { defs, multipliers, withWeapon } from "./support/combatFixture";

const SIZE = 64;
const TARGET_TILE = 30;
const BISECTIONS = 40;
const PROBE_STEP = 0.25;
const PROBES = 24;

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [3, 3],
  [3, 2],
  [2, 3],
  [-3, 2],
  [3, -2],
  [-2, -3],
  [1, 3],
  [3, 1],
  [-1, 2],
  [2, -1],
  [5, 2],
  [-5, 3],
  [1, -7],
  [-7, -2],
];

const TARGETS = [
  ["yard", "structure"],
  ["power", "structure"],
  ["refinery", "structure"],
  ["emplacement", "structure"],
  ["infantry", "unit"],
] as const;

const RANGES = [4000, 4950, 12000];

interface Rig {
  readonly world: World;
  readonly attacker: number;
  readonly target: number;
  readonly index: SpatialHash;
  readonly table: ReturnType<typeof combatTable>;
}

function rigFor(targetId: string, kind: "structure" | "unit", range: number): Rig {
  const table = combatTable(withWeapon("infantry", { range }), multipliers);
  const world = createWorld({ width: SIZE, height: SIZE, seed: 1, players: [] });
  const entry = kind === "structure" ? defs.structure(targetId) : defs.unit(targetId);
  const infantry = defs.unit("infantry")?.index;
  if (!entry || infantry === undefined) throw new Error("fixture def missing");
  const spawn = (def: number, entityKind: number): number =>
    spawnEntity(world, {
      def,
      kind: entityKind,
      owner: 0,
      x: TARGET_TILE * ONE,
      y: TARGET_TILE * ONE,
      hp: 1,
    });
  const target = spawn(entry.index, kind === "structure" ? EntityKind.structure : EntityKind.unit);
  const attacker = spawn(infantry, EntityKind.unit);
  const index = new SpatialHash(SIZE, SIZE, 4);
  indexTarget(index, world, table, target);
  return { world, attacker, target, index, table };
}

function placeAttackerCentre(rig: Rig, x: number, y: number): void {
  rig.world.store.x[rig.attacker] = Math.round(x) - (ONE >> 1);
  rig.world.store.y[rig.attacker] = Math.round(y) - (ONE >> 1);
}

function inReach(rig: Rig, reach: number): boolean {
  return gapSquared(rig.world, rig.table, rig.attacker, rig.target) <= reach * reach;
}

function edgeDistance(rig: Rig, unit: readonly [number, number], reach: number): number {
  const centre = centreOf(rig.world, rig.table, rig.target);
  let low = 0;
  let high = reach + 4 * ONE;
  for (let step = 0; step < BISECTIONS; step++) {
    const middle = (low + high) / 2;
    placeAttackerCentre(rig, centre.x + middle * unit[0], centre.y + middle * unit[1]);
    if (inReach(rig, reach)) low = middle;
    else high = middle;
  }
  return low;
}

describe("candidatesInReach covers every target within reach", () => {
  it.each(TARGETS.flatMap(([id, kind]) => RANGES.map((range) => [id, kind, range] as const)))(
    "a %s target (%s) at range %i from every direction, on and just inside the edge",
    (targetId, kind, range) => {
      const rig = rigFor(targetId, kind, range);
      const reach = rig.table.range[rig.world.store.def[rig.attacker]];
      const centre = centreOf(rig.world, rig.table, rig.target);
      for (const [dx, dy] of DIRECTIONS) {
        const norm = Math.hypot(dx, dy);
        const unit: [number, number] = [dx / norm, dy / norm];
        const edge = edgeDistance(rig, unit, reach);
        for (let probe = 0; probe < PROBES; probe++) {
          const distance = edge - probe * PROBE_STEP;
          placeAttackerCentre(rig, centre.x + distance * unit[0], centre.y + distance * unit[1]);
          if (!inReach(rig, reach)) continue;
          const found = candidatesInReach(
            rig.index,
            centreOf(rig.world, rig.table, rig.attacker),
            reach,
            rig.table.slack,
          );
          expect(found, `direction ${String(dx)},${String(dy)} probe ${String(probe)}`).toContain(
            rig.target,
          );
        }
      }
    },
  );

  it("prunes a target that is far beyond reach", () => {
    const rig = rigFor("yard", "structure", 4000);
    placeAttackerCentre(rig, 2 * ONE, 2 * ONE);
    const found = candidatesInReach(
      rig.index,
      centreOf(rig.world, rig.table, rig.attacker),
      rig.table.range[rig.world.store.def[rig.attacker]],
      rig.table.slack,
    );
    expect(found).toEqual([]);
  });
});
