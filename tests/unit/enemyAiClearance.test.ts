import { describe, expect, it } from "vitest";
import { despawnEntity, type World } from "../../src/sim/world";
import { ENEMY_SEAT, aiWorld } from "./support/enemyAiFixture";
import {
  YARD_TILES,
  addItem,
  keepSlab,
  snapshotOf,
  spawn,
  structureIndex,
  withCandidates,
} from "./support/enemyAiSnapshotKit";

interface Tile {
  x: number;
  y: number;
}

const REFINERY_AT = { x: 16, y: 7 };
const REFINERY_TILES = [16, 17, 18].flatMap((x) => [7, 8].map((y) => ({ x, y })));
const BOX = [14, 15, 16, 17, 18, 19, 20].flatMap((x) => [5, 6, 7, 8, 9, 10].map((y) => ({ x, y })));
const FREE_RING_TILE = { x: 19, y: 7 };
const GATE = { x: 20, y: 7 };
const SIDE_TILE = { x: 19, y: 6 };
const SIDE_GATE = { x: 20, y: 6 };
const FAR_TILE = { x: 13, y: 10 };

function same(a: Tile, b: Tile): boolean {
  return a.x === b.x && a.y === b.y;
}

function without(tiles: readonly Tile[], removed: readonly Tile[]): Tile[] {
  return tiles.filter((tile) => !removed.some((other) => same(tile, other)));
}

function emplacementItem(world: World): number {
  return addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
}

function refineryWalledInBut(
  open: readonly Tile[],
  extraSlab: readonly Tile[] = [],
): { world: World; walls: Map<string, number> } {
  const world = aiWorld();
  spawn(world, "refinery", ENEMY_SEAT, REFINERY_AT);
  keepSlab(world, [...BOX, ...YARD_TILES, ...extraSlab]);
  const wallTiles = without(BOX, [...REFINERY_TILES, ...YARD_TILES, ...open]);
  const walls = new Map(
    wallTiles.map((tile) => [`${tile.x},${tile.y}`, spawn(world, "emplacement", ENEMY_SEAT, tile)]),
  );
  return { world, walls };
}

function removeWall(world: World, walls: Map<string, number>, tile: Tile): void {
  const wall = walls.get(`${tile.x},${tile.y}`);
  if (wall === undefined) throw new Error(`no wall at ${tile.x},${tile.y}`);
  despawnEntity(world, wall);
}

describe("placement keeps a path out of a refinery's dock ring", () => {
  it("does not build on the last free dock tile or on the gate beside it", () => {
    const { world } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("builds on a dock tile while another way out remains", () => {
    const { world, walls } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    removeWall(world, walls, SIDE_TILE);
    removeWall(world, walls, SIDE_GATE);
    const watch = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: FREE_RING_TILE });
  });

  it("does not keep a path for another seat's refinery", () => {
    const { world } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    const { store } = world;
    for (const id of store.alive()) {
      if (store.def[id] === structureIndex("refinery")) store.owner[id] = 0;
    }
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).not.toEqual({});
  });

  it("keeps the path open for a refinery the seat has queued but not yet placed", () => {
    const { world } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    const { store } = world;
    for (const id of [...store.alive()]) {
      if (store.def[id] === structureIndex("refinery")) despawnEntity(world, id);
    }
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [refinery]: REFINERY_AT });
  });

  it("counts another seat's structures as walls too", () => {
    const { world, walls } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    for (const wall of walls.values()) world.store.owner[wall] = 0;
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("leaves a ring that is already shut in alone", () => {
    const { world } = refineryWalledInBut([], [FAR_TILE]);
    const watch = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: FAR_TILE });
  });

  it("does not place a refinery whose own ring would be shut in", () => {
    const { world } = refineryWalledInBut([]);
    for (const id of [...world.store.alive()]) {
      if (world.store.def[id] === structureIndex("refinery")) despawnEntity(world, id);
    }
    addItem(world, { index: structureIndex("refinery"), cost: 450, spent: 450, ready: true });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("counts a site already given to one structure when it checks the next", () => {
    const { world, walls } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    removeWall(world, walls, SIDE_TILE);
    removeWall(world, walls, SIDE_GATE);
    const first = emplacementItem(world);
    const second = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [first]: FREE_RING_TILE, [second]: GATE });
  });

  it("lists a structure as unplaceable when only the path out stops it", () => {
    const { world } = refineryWalledInBut([FREE_RING_TILE, GATE]);
    expect(withCandidates(world, ["emplacement"]).unplaceableStructures).toEqual(["emplacement"]);
  });
});

describe("placement keeps a producer's spawn exit open", () => {
  const BARRACKS_AT = { x: 16, y: 5 };
  const BARRACKS_TILES = [16, 17].flatMap((x) => [5, 6].map((y) => ({ x, y })));
  const EXIT_TILE = { x: 16, y: 7 };
  const EXIT_GATE = { x: 16, y: 8 };
  const SIDE_EXIT = { x: 17, y: 7 };
  const SIDE_EXIT_GATE = { x: 17, y: 8 };
  const PEN = [14, 15, 16, 17, 18, 19, 20].flatMap((x) => [5, 6, 7, 8].map((y) => ({ x, y })));

  function barracksPenWith(open: readonly Tile[]): World {
    const world = aiWorld();
    spawn(world, "barracks", ENEMY_SEAT, BARRACKS_AT);
    keepSlab(world, [...PEN, ...YARD_TILES]);
    const walls = without(PEN, [...BARRACKS_TILES, ...YARD_TILES, EXIT_TILE, EXIT_GATE, ...open]);
    for (const wall of walls) spawn(world, "emplacement", ENEMY_SEAT, wall);
    return world;
  }

  it("does not build on the last free exit tile or the gate below it", () => {
    const world = barracksPenWith([]);
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("builds on the exit gate while another way out remains", () => {
    const world = barracksPenWith([SIDE_EXIT, SIDE_EXIT_GATE]);
    const watch = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: EXIT_GATE });
  });

  it("does not keep the exit of another seat's producer open", () => {
    const world = barracksPenWith([]);
    for (const id of world.store.alive()) {
      if (world.store.def[id] === structureIndex("barracks")) world.store.owner[id] = 0;
    }
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).not.toEqual({});
  });

  it("leaves an exit that is already shut in alone", () => {
    const world = barracksPenWith([]);
    spawn(world, "emplacement", ENEMY_SEAT, EXIT_GATE);
    const watch = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: EXIT_TILE });
  });
});

describe("placement keeps a path out for the seat's own units", () => {
  const UNIT_TILE = { x: 16, y: 7 };
  const GATE_BELOW = { x: 16, y: 8 };
  const SIDE_TILES = [
    { x: 17, y: 7 },
    { x: 17, y: 8 },
  ];
  const PEN = [15, 16, 17, 18].flatMap((x) => [5, 6, 7, 8].map((y) => ({ x, y })));

  function penWithUnit(owner: number, open: readonly Tile[]): World {
    const world = aiWorld();
    keepSlab(world, [...PEN, ...YARD_TILES]);
    const walls = without(PEN, [UNIT_TILE, GATE_BELOW, ...open]);
    for (const wall of walls) spawn(world, "emplacement", ENEMY_SEAT, wall);
    spawn(world, "infantry", owner, UNIT_TILE);
    return world;
  }

  it("does not wall in a unit on its last free way out", () => {
    const world = penWithUnit(ENEMY_SEAT, []);
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("builds on the gate while the unit has another way out", () => {
    const world = penWithUnit(ENEMY_SEAT, SIDE_TILES);
    const watch = emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: GATE_BELOW });
  });

  it("does not keep a path open for another seat's unit", () => {
    const world = penWithUnit(0, []);
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).not.toEqual({});
  });
});

describe("placement keeps a path out of a refinery on the edge of the map", () => {
  const WIDTH = 24;
  const HEIGHT = 16;
  const SIZE = { w: 3, h: 2 };

  function edgeWorld(origin: Tile): { world: World; free: Tile[] } {
    const world = aiWorld();
    spawn(world, "refinery", ENEMY_SEAT, origin);
    const box = [];
    for (let x = Math.max(0, origin.x - 2); x <= Math.min(WIDTH - 1, origin.x + SIZE.w + 1); x++) {
      for (
        let y = Math.max(0, origin.y - 2);
        y <= Math.min(HEIGHT - 1, origin.y + SIZE.h + 1);
        y++
      ) {
        box.push({ x, y });
      }
    }
    const towardsRight = origin.x + SIZE.w + 1 < WIDTH;
    const step = towardsRight ? 1 : -1;
    const ringTile = { x: towardsRight ? origin.x + SIZE.w : origin.x - 1, y: origin.y };
    const gate = { x: ringTile.x + step, y: ringTile.y };
    const free = [ringTile, gate];
    const footprint = REFINERY_TILES.map(({ x, y }) => ({
      x: x - REFINERY_AT.x + origin.x,
      y: y - REFINERY_AT.y + origin.y,
    }));
    keepSlab(world, box);
    for (const wall of without(box, [...footprint, ...free])) {
      spawn(world, "emplacement", ENEMY_SEAT, wall);
    }
    return { world, free };
  }

  it.each([
    ["left", { x: 0, y: 12 }],
    ["right", { x: 21, y: 12 }],
    ["top", { x: 6, y: 0 }],
    ["bottom", { x: 14, y: 14 }],
  ])("does not close the last way out of a refinery on the %s edge", (_edge, origin) => {
    const { world } = edgeWorld(origin);
    emplacementItem(world);
    expect(snapshotOf(world).placementSites).toEqual({});
  });
});
