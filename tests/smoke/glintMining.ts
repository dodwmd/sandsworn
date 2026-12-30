import type { Cdp } from "./cdp.ts";
import {
  glintPairs,
  presentOwnIds,
  sendCommands,
  simTick,
  statesOf,
  unitReport,
  waitTicks,
  type Waited,
} from "./commandWire.ts";
import { colourAt, minimapColourAt, near } from "./glintPixels.ts";
import { sendControl } from "./page.ts";
import type { Point } from "./screenScan.ts";
import {
  amountOf,
  centreCameraOn,
  centrePixel,
  hover,
  MINIMAP_SAND_RGB,
  SAND_RGB,
  type MapSize,
} from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const MINING_SPEED = 4;
const CANDIDATES = 6;
const WORKING_BUDGET = { ticks: 400, wallMs: 90000 };
const EMPTY_BUDGET = { ticks: 4000, wallMs: 240000 };
const FREE_BUDGET = { ticks: 60, wallMs: 60000 };
const FREE_TRIES = 12;
const PROBE_OFFSETS: Point[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: -3, y: 0 },
  { x: 0, y: 3 },
  { x: 0, y: -3 },
  { x: 7, y: 7 },
  { x: -7, y: -7 },
];

interface Candidate {
  readonly tile: number;
  readonly cell: Point;
  readonly amount: number;
}

const pause = (page: Cdp): Promise<void> => sendControl(page, { type: "control", action: "pause" });

async function resumeAtMiningSpeed(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "speed", value: MINING_SPEED });
  await sendControl(page, { type: "control", action: "resume" });
}

async function candidates(page: Cdp, map: MapSize): Promise<Candidate[]> {
  const pairs = Object.entries(await glintPairs(page));
  return pairs
    .flatMap(([tile, amount]) =>
      amount !== undefined && amount > 0 ? [{ tile: Number(tile), amount }] : [],
    )
    .sort((a, b) => a.amount - b.amount)
    .slice(0, CANDIDATES)
    .map(({ tile, amount }) => ({
      tile,
      amount,
      cell: { x: tile % map.width, y: Math.floor(tile / map.width) },
    }));
}

async function sightingProblem(
  page: Cdp,
  found: Candidate,
  map: MapSize,
): Promise<string | undefined> {
  await centreCameraOn(page, found.cell, map);
  const at = await centrePixel(page);
  const tip = await hover(page, at);
  const ground = await colourAt(page, at);
  const label = `tile ${JSON.stringify(found.cell)} wire ${String(found.amount)}`;
  if (amountOf(tip) !== found.amount) return `${label} but the tip read ${String(tip)}`;
  if (near(ground, SAND_RGB)) return `${label} but the ground there was drawn as sand`;
  const minimap = await minimapColourAt(page, found.cell);
  return near(minimap, MINIMAP_SAND_RGB) ? `${label} but the minimap showed sand` : undefined;
}

interface Chosen {
  readonly found?: Candidate;
  readonly why: string[];
}

async function chooseTile(page: Cdp, map: MapSize): Promise<Chosen> {
  const listed = await candidates(page, map);
  const why = [`${String(listed.length)} glint tiles known from the wire`];
  for (const found of listed) {
    const problem = await sightingProblem(page, found, map);
    if (!problem) return { found, why };
    why.push(problem);
  }
  return { why };
}

async function startedHarvesting(page: Cdp, ids: readonly number[]): Promise<number[]> {
  const states = await statesOf(page);
  return ids.filter((id) => (states[String(id)] ?? 0) !== 0);
}

async function orderEveryUnit(page: Cdp, cell: Point): Promise<Waited & { ids: number[] }> {
  const ids = await presentOwnIds(page, LOCAL_PLAYER);
  await sendCommands(
    page,
    ids.map((id) => ({ type: "harvest", unitIds: [id], x: cell.x, y: cell.y })),
  );
  await resumeAtMiningSpeed(page);
  const waited = await waitTicks(page, WORKING_BUDGET, async () => {
    return (await startedHarvesting(page, ids)).length > 0;
  });
  return { ...waited, ids };
}

const describeWait = (waited: Waited): string =>
  `${String(waited.ticks)} ticks in ${String(waited.wallMs)} ms`;

type Pairs = Record<string, number | undefined>;

function emptiedSince(before: Pairs, now: Pairs): number | undefined {
  const tile = Object.keys(now).find((key) => now[key] === 0 && (before[key] ?? 0) > 0);
  return tile === undefined ? undefined : Number(tile);
}

async function untilSomeTileEmpties(page: Cdp, before: Pairs): Promise<Waited & { tile?: number }> {
  let tile: number | undefined;
  const waited = await waitTicks(page, EMPTY_BUDGET, async () => {
    tile = emptiedSince(before, await glintPairs(page));
    return tile !== undefined;
  });
  return { ...waited, tile };
}

interface Reading {
  readonly tip: string | null;
  readonly drawnAsSand: boolean;
  readonly minimapSand: boolean;
}

async function sandProbe(page: Cdp, centre: Point): Promise<Point | undefined> {
  for (const offset of PROBE_OFFSETS) {
    const at = { x: centre.x + offset.x, y: centre.y + offset.y };
    if ((await hover(page, at)) === "Sand") return at;
  }
  return undefined;
}

async function anyDrawnAsSand(page: Cdp, centre: Point): Promise<boolean> {
  for (const offset of PROBE_OFFSETS) {
    const at = { x: centre.x + offset.x, y: centre.y + offset.y };
    if (near(await colourAt(page, at), SAND_RGB)) return true;
  }
  return false;
}

async function read(page: Cdp, centre: Point, cell: Point): Promise<Reading> {
  const sandAt = await sandProbe(page, centre);
  return {
    tip: sandAt ? "Sand" : await hover(page, centre),
    drawnAsSand: sandAt !== undefined && (await anyDrawnAsSand(page, centre)),
    minimapSand: near(await minimapColourAt(page, cell), MINIMAP_SAND_RGB),
  };
}

const settled = (reading: Reading): boolean =>
  reading.tip === "Sand" && reading.drawnAsSand && reading.minimapSand;

async function emptiedProblems(page: Cdp, cell: Point): Promise<string[]> {
  const centre = await centrePixel(page);
  let reading = await read(page, centre, cell);
  for (let tries = 0; !settled(reading) && tries < FREE_TRIES; tries++) {
    await resumeAtMiningSpeed(page);
    await waitTicks(page, FREE_BUDGET, () => Promise.resolve(false));
    await pause(page);
    reading = await read(page, centre, cell);
  }
  if (settled(reading)) return [];
  return [
    `the mined-out tile ${JSON.stringify(cell)} did not settle as sand: tip ${String(reading.tip)}, drawn as sand ${String(reading.drawnAsSand)}, minimap sand ${String(reading.minimapSand)}`,
  ];
}

export async function miningProblems(page: Cdp, map: MapSize): Promise<string[]> {
  const { found, why } = await chooseTile(page, map);
  if (!found) return [`no known glint tile could be hovered: ${why.join("; ")}`];
  const before = { ...(await glintPairs(page)) };
  const ordered = await orderEveryUnit(page, found.cell);
  const ids = `own ids ${ordered.ids.join()}`;
  if (!ordered.met) {
    return [
      `no unit began harvesting tile ${JSON.stringify(found.cell)} in ${describeWait(ordered)} (${ids})`,
    ];
  }
  const emptied = await untilSomeTileEmpties(page, before);
  await pause(page);
  if (emptied.tile === undefined) {
    const left = String((await glintPairs(page))[String(found.tile)]);
    return [
      `no tile was emptied after ${describeWait(emptied)} at tick ${String(await simTick(page))}: ordered tile ${JSON.stringify(found.cell)} had ${String(found.amount)}, ${left} left; units ${await unitReport(page, ordered.ids)}`,
    ];
  }
  const cell = { x: emptied.tile % map.width, y: Math.floor(emptied.tile / map.width) };
  await centreCameraOn(page, cell, map);
  return emptiedProblems(page, cell);
}
