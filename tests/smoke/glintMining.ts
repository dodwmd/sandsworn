import type { Cdp } from "./cdp.ts";
import { emptiedProblems } from "./glintSand.ts";
import { chooseTile } from "./glintTarget.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

interface Scope {
  __simWorkers?: EventTarget[];
  __lastSnapshot?: { tick: number };
}

function deliverEmptied(scope: Scope, tile: number): boolean {
  const last = scope.__lastSnapshot;
  const worker = scope.__simWorkers?.[0];
  if (!last || !worker) return false;
  const snapshot = { ...last, tick: last.tick + 1, events: [], glint: new Int32Array([tile, 0]) };
  worker.dispatchEvent(new MessageEvent("message", { data: snapshot }));
  return true;
}

export async function depletionProblems(page: Cdp, map: MapSize, base: Point): Promise<string[]> {
  const { found, why } = await chooseTile(page, map, base);
  if (!found) return [`no known glint tile could be hovered: ${why.join("; ")}`];
  await centreCameraOn(page, found.cell, map);
  const delivered = await evaluate(
    page,
    `(${deliverEmptied.toString()})(window, ${String(found.tile)})`,
  );
  if (delivered !== true) return ["no sim worker or snapshot to report the tile at 0 from"];
  return emptiedProblems(page, found.cell);
}
