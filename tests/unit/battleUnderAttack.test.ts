// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { putImageData } from "./support/controlsHooks";
import { snapshotOfRows } from "./support/snapshotFixtures";
import {
  battle,
  harness,
  OWN,
  OWN_TANK,
  startBattleFixture,
  unitRow,
} from "./support/battleFixture";

const MAP_SIZE = 96;
const STRUCK = { x: 30, y: 20 };
const RED = [255, 40, 40, 255];

startBattleFixture();

function deliverStrike(owner: number): void {
  const strike = { type: "assetAttacked", id: 9, owner, ...STRUCK, structure: true };
  battle.transport.deliver({
    ...snapshotOfRows(2, [unitRow(OWN_TANK, OWN, 48.5, 48.5)]),
    events: [strike],
  });
  harness.frame();
}

function lastMinimapPixel(cell: { x: number; y: number }): number[] {
  const image = putImageData.mock.calls.at(-1)?.[0] as { data: Uint8ClampedArray };
  const offset = (cell.y * MAP_SIZE + cell.x) * 4;
  return [...image.data.slice(offset, offset + 4)];
}

const banner = (): HTMLButtonElement | null =>
  battle.root.querySelector<HTMLButtonElement>(".ui-alert-banner");

describe("under attack in the mounted battle", () => {
  it("pings the minimap red at the struck tile", () => {
    deliverStrike(OWN);
    expect(lastMinimapPixel(STRUCK)).toEqual(RED);
  });

  it("shows the banner and jumps the camera to the struck tile on click", () => {
    deliverStrike(OWN);
    expect(banner()?.textContent).toBe("Base under attack");
    banner()?.click();
    const camera = harness.engine.scenes[0].activeCamera as unknown as {
      target: { x: number; z: number };
    };
    expect([camera.target.x, camera.target.z]).toEqual([STRUCK.x + 0.5, STRUCK.y + 0.5]);
  });

  it("raises nothing for a strike on an enemy asset", () => {
    deliverStrike(1);
    expect(banner()?.hidden).toBe(true);
    expect(lastMinimapPixel(STRUCK)).not.toEqual(RED);
  });

  it("removes the banner when the battle ends", () => {
    battle.host.end();
    expect(banner()).toBeNull();
  });
});
