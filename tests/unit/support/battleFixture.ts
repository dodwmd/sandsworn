import { afterEach, beforeEach, vi } from "vitest";
import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createBattleHost, type BattleHost } from "../../../src/game/battleHost";
import type { ClientMessage } from "../../../src/game/protocol";
import { createProjector } from "../../../src/render/scenePicking";
import { EntityKind } from "../../../src/sim/defs";
import { mouse, sizedElement } from "../../ui/support/pointerFixture";
import { putImageData, stubCanvasContext } from "./controlsHooks";
import { defIndexOf } from "./defIndex";
import { engineHarness } from "./engineHarness";
import { transportFactory, type FakeWorkerTransport } from "./fakeWorkerTransport";
import { snapshotOfRows, type Row } from "./snapshotFixtures";

export const data = loadGameData(rawGameContent);
const TANK = defIndexOf(data, "medium-tank");
const YARD = defIndexOf(data, "yard");
export const REFINERY = defIndexOf(data, "refinery");
export const HARVESTER = defIndexOf(data, "harvester");
export const OWN_TANK = 11;
export const FAR_TANK = 12;
export const ENEMY_TANK = 21;
export const OWN = 0;
export const ENEMY = 1;

export const harness = engineHarness();

interface Battle {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  host: BattleHost;
  transport: FakeWorkerTransport;
  workers: ReturnType<typeof transportFactory>;
}

export const battle = {} as Battle;

export function unitRow(id: number, owner: number, x: number, y: number): Row {
  return { id, x, y, owner, def: TANK, kind: EntityKind.unit };
}

export function structureRow(id: number, owner: number, x: number, y: number): Row {
  return { id, x, y, owner, def: YARD, kind: EntityKind.structure };
}

const BASE_ROWS = (): Row[] => [
  unitRow(OWN_TANK, OWN, 48.5, 48.5),
  unitRow(FAR_TANK, OWN, 52.5, 44.5),
  unitRow(ENEMY_TANK, ENEMY, 44.5, 52.5),
];

export function deliverMore(rows: Row[]): void {
  battle.transport.deliver(snapshotOfRows(2, [...BASE_ROWS(), ...rows]));
}

export function pixelOf(x: number, z: number): [number, number] {
  const at = createProjector(harness.engine.scenes[0], harness.engine)({ x, z });
  if (!at) throw new Error("off screen");
  return [at.sx, at.sy];
}

export function rightClickAt(x: number, z: number): void {
  mouse(battle.canvas, "contextmenu", pixelOf(x, z), { button: 2 });
}

export function commandsPosted(): ClientMessage[] {
  return battle.transport.posted.filter((message) => message.type === "commands");
}

export function selectOwnTank(): void {
  const at = pixelOf(48.5, 48.5);
  mouse(battle.canvas, "mousedown", at);
  mouse(window, "mouseup", at);
}

export function startBattleFixture(): void {
  beforeEach(() => {
    stubCanvasContext();
    battle.canvas = sizedElement(
      "canvas",
      harness.engine.getRenderWidth(),
      harness.engine.getRenderHeight(),
    );
    battle.root = document.createElement("div");
    document.body.append(battle.root);
    battle.workers = transportFactory();
    battle.host = createBattleHost({
      engine: harness.engine,
      canvas: battle.canvas,
      root: battle.root,
      data,
      createTransport: battle.workers.create,
      onError: vi.fn(),
      onOutcome: vi.fn(),
    });
    battle.host.start("level-01", "meridian");
    battle.transport = battle.workers.created[0];
    battle.transport.deliver(snapshotOfRows(1, BASE_ROWS()));
  });

  afterEach(() => {
    battle.host.end();
    putImageData.mockClear();
    document.body.replaceChildren();
  });
}
