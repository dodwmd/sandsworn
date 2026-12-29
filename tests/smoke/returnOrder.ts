import type { Cdp } from "./cdp.ts";
import {
  commandAfter,
  recordWire,
  sentCommands,
  waitForWorkers,
  workingIds,
} from "./commandWire.ts";
import { click, type Point } from "./screenScan.ts";

const SWEEP_X = { from: 520, to: 720, step: 14 };
const SWEEP_Y = { from: 225, to: 325, step: 10 };
const REPLY_WAIT_MS = 250;
const GROUND = { x: 1000, y: 540 };

function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SWEEP_Y.from; y <= SWEEP_Y.to; y += SWEEP_Y.step) {
    for (let x = SWEEP_X.from; x <= SWEEP_X.to; x += SWEEP_X.step) points.push({ x, y });
  }
  return points;
}

const sameIds = (a: number[], b: number[]): boolean =>
  a.slice().sort().join() === b.slice().sort().join();

export async function returnOrderProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  if (!(await waitForWorkers(page)))
    return ["no harvester was working, so no unload could be checked"];
  const first = (await sentCommands(page)).length;
  await click(page, GROUND, "right");
  const probe = await commandAfter(page, first, "move", REPLY_WAIT_MS * 8);
  const selection = probe?.unitIds ?? [];
  for (const at of sweepPoints()) {
    const seen = (await sentCommands(page)).length;
    await click(page, at, "right");
    const reply = await commandAfter(page, seen, "returnCargo", REPLY_WAIT_MS);
    if (reply) {
      const working = await workingIds(page);
      const expected = selection.filter((id) => working.includes(id));
      return selection.length > 0 && sameIds(reply.unitIds ?? [], expected)
        ? []
        : ["the unload order did not name exactly the selected harvesters"];
    }
  }
  return ["no right click on the base sent returnCargo, so the refinery did not unload harvesters"];
}
