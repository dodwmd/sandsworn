// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudRecord } from "../../src/game/protocol";
import { createDefLookup } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { selectionPorts } from "../unit/support/selectionPorts";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { installEconomy } from "../../src/sim/economy";
import { economyTables } from "../../src/sim/economyTables";
import { flierLookup } from "../../src/sim/fliers";
import { footprintTable } from "../../src/sim/footprints";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import {
  requireFaction,
  requireLevel,
  spawnShipped,
  withoutWyrms,
} from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const [{ x: FIELD_X, y: FIELD_Y }] = level.glintFields;
const TICKS = 400;
const SAMPLE_EVERY = 5;
const GLINT_TEXT = /Glint (\d+)/;

function mineAndShow(): number[] {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  installEconomy(sim, economyTables(data, defs, defSpeedTable(data, defs)), {
    footprints: footprintTable(data, defs),
    isFlier: flierLookup(defs),
  });
  spawnShipped(sim, defs, "refinery", { owner: 0, x: 26, y: 76 });
  const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, x: 26, y: 72 });
  sim.submit({ type: "harvest", unitIds: [harvester], x: FIELD_X, y: FIELD_Y }, 0);
  let feed: ((hud: HudRecord) => void) | undefined;
  const root = document.createElement("div");
  const stop = mountBattleHud(
    root,
    {
      hud: undefined,
      onHud(listener) {
        feed = listener;
        return () => undefined;
      },
      onSnapshot: () => () => undefined,
    },
    {
      defs,
      faction: requireFaction(data, "meridian"),
      queueLimit: 5,
      slabCost: 20,
      sellRefundPercent: 50,
      repairCostPercent: 25,
      repairHpPerSecond: 20,
      submit: () => undefined,
      placement: new PlacementMode(0),
      ...selectionPorts(),
    },
  );
  const shown: number[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    sim.step();
    if (tick % SAMPLE_EVERY !== 0) continue;
    feed?.(buildHud(sim.world, 0));
    shown.push(Number(GLINT_TEXT.exec(root.textContent)?.[1]));
  }
  stop();
  return shown;
}

describe("hud glint readout against the real economy", () => {
  it("ticks up as a harvester delivers to a refinery", () => {
    const shown = mineAndShow();
    expect(shown.at(-1)).toBeGreaterThan(shown[0]);
    expect(shown.every((value, index) => index === 0 || value >= shown[index - 1])).toBe(true);
  });
});
