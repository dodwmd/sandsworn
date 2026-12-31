import type { Cdp } from "./cdp.ts";
import { glintPairs, simTick } from "./commandWire.ts";
import { mineUntilATileEmpties, pause } from "./glintHarvest.ts";
import { emptiedProblems } from "./glintSand.ts";
import { chooseTile } from "./glintTarget.ts";
import type { Point } from "./screenScan.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

export async function miningProblems(page: Cdp, map: MapSize, base: Point): Promise<string[]> {
  const { found, why } = await chooseTile(page, map, base);
  if (!found) return [`no known glint tile could be hovered: ${why.join("; ")}`];
  const before = { ...(await glintPairs(page)) };
  const mined = await mineUntilATileEmpties(page, found, before);
  await pause(page);
  if (mined.tile === undefined) {
    const left = String((await glintPairs(page))[String(found.tile)]);
    return [
      `no tile was emptied after ${String(mined.ticks)} ticks in ${String(mined.wallMs)} ms at tick ${String(await simTick(page))}: nearest tile ${JSON.stringify(found.cell)} had ${String(found.amount)}, ${left} left; units ${mined.report}`,
    ];
  }
  const cell = { x: mined.tile % map.width, y: Math.floor(mined.tile / map.width) };
  await centreCameraOn(page, cell, map);
  return emptiedProblems(page, cell, base);
}
