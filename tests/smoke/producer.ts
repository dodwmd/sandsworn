import type { Cdp } from "./cdp.ts";
import { recordWire, sentCommands, waitFor } from "./commandWire.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { pauseSim } from "./workerProbe.ts";
import { BARRACKS, buildBarracks } from "./producerBuild.ts";
import { widePanelProblems } from "./producerWide.ts";
import { structureQueuedProblems } from "./producerStructureQueued.ts";
import { producerLayoutProblems } from "./producerLayout.ts";
import { leftClick, type Point } from "./producerMouse.ts";
import { readPanel, selectBarracks, selectOtherStructure } from "./producerPanel.ts";
import {
  cancelAll,
  fillQueueProblems,
  shiftEnterProblems,
  listingProblems,
  queueFlowProblems,
} from "./producerQueue.ts";

const HOOK_SNAPSHOTS = `(() => {
  window.__ownDefs = new Map();
  window.__simWorkers[0].addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    window.__simTick = data.tick;
    data.entities.owner.forEach((owner, row) => {
      if (owner === 0) window.__ownDefs.set(data.entities.id[row], data.entities.def[row]);
    });
  });
})()`;

async function nonProducerProblems(page: Cdp): Promise<string[]> {
  const other = await selectOtherStructure(page);
  if (!other) return ["no click selected a structure other than the Barracks"];
  const shows = other.unitsShown || other.units.length > 0;
  return shows ? [`the ${other.name} panel listed units to train`] : [];
}

const SHORT_SCREEN = { width: 1280, height: 434, deviceScaleFactor: 1, mobile: false };
const SELL_CENTRE = `(() => {
  const box = document.querySelector("#ui .ui-structure-sell").getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;
const SETTLE_MS = 700;
const AWAY_FROM_PANEL = { x: 20, y: 20 };
const PANEL_GONE_MS = 3000;

async function sellBarracks(page: Cdp, placedAt: Point): Promise<string[]> {
  await page.send("Emulation.setDeviceMetricsOverride", SHORT_SCREEN);
  await sleep(SETTLE_MS);
  try {
    if (!(await selectBarracks(page, placedAt))) return [`the ${BARRACKS} could not be reselected`];
    const at = (await evaluate(page, SELL_CENTRE)) as Point;
    const before = (await sentCommands(page)).length;
    await leftClick(page, at);
    const closed = await waitFor(async () => (await readPanel(page)) === null, PANEL_GONE_MS);
    await sleep(SETTLE_MS);
    await leftClick(page, at);
    const extra = (await sentCommands(page)).slice(before).filter((c) => c.type !== "sell");
    return [
      ...(closed ? [] : [`selling the ${BARRACKS} left its panel open`]),
      ...(extra.length === 0
        ? []
        : [
            `at 1280x434 a second click at the Sell place sent ${extra.map((c) => c.type).join(",")}`,
          ]),
    ];
  } finally {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...AWAY_FROM_PANEL });
    await page.send("Emulation.clearDeviceMetricsOverride");
    await sleep(SETTLE_MS);
  }
}

async function inspectProducer(page: Cdp, placedAt: Point): Promise<string[]> {
  const problems = listingProblems(await readPanel(page));
  if (problems.length > 0) return problems;
  problems.push(...(await queueFlowProblems(page)));
  problems.push(...(await fillQueueProblems(page)));
  problems.push(...(await producerLayoutProblems(page, () => cancelAll(page))));
  await cancelAll(page);
  problems.push(...(await shiftEnterProblems(page)));
  await cancelAll(page);
  problems.push(...(await structureQueuedProblems(page)));
  problems.push(...(await widePanelProblems(page)));
  problems.push(...(await nonProducerProblems(page)));
  problems.push(...(await sellBarracks(page, placedAt)));
  return problems;
}

export async function producerProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  await evaluate(page, HOOK_SNAPSHOTS);
  await sendControl(page, { type: "control", action: "resume" });
  try {
    return await buildAndInspect(page);
  } finally {
    await pauseSim(page);
  }
}

async function buildAndInspect(page: Cdp): Promise<string[]> {
  const placed = await buildBarracks(page);
  if (typeof placed === "string") return [placed];
  if (!(await selectBarracks(page, placed))) {
    return [`no click near the placed ${BARRACKS} selected it`];
  }
  return inspectProducer(page, placed);
}
