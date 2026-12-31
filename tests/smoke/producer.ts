import type { Cdp } from "./cdp.ts";
import { recordWire } from "./commandWire.ts";
import { evaluate, sendControl } from "./page.ts";
import { pauseSim } from "./workerProbe.ts";
import { BARRACKS, buildBarracks } from "./producerBuild.ts";
import { producerLayoutProblems } from "./producerLayout.ts";
import type { Point } from "./producerMouse.ts";
import {
  SELL_BUTTON,
  clickButton,
  readPanel,
  selectBarracks,
  selectOtherStructure,
} from "./producerPanel.ts";
import {
  cancelAll,
  fillQueueProblems,
  listingProblems,
  queueFlowProblems,
} from "./producerQueue.ts";

const HOOK_SNAPSHOTS = `(() => {
  window.__ownDefs = new Map();
  window.__simWorkers[0].addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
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

async function sellBarracks(page: Cdp, placedAt: Point): Promise<string[]> {
  if (!(await selectBarracks(page, placedAt))) return [`the ${BARRACKS} could not be reselected`];
  await clickButton(page, SELL_BUTTON, 0);
  return (await readPanel(page)) === null ? [] : [`selling the ${BARRACKS} left its panel open`];
}

async function inspectProducer(page: Cdp, placedAt: Point): Promise<string[]> {
  const problems = listingProblems(await readPanel(page));
  if (problems.length > 0) return problems;
  problems.push(...(await queueFlowProblems(page)));
  problems.push(...(await fillQueueProblems(page)));
  problems.push(...(await producerLayoutProblems(page)));
  await cancelAll(page);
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
