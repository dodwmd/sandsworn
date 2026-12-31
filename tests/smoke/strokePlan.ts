import type { Cdp } from "./cdp.ts";
import { requireBattle } from "./battleEnded.ts";
import { sleep } from "./page.ts";
import { mouse, type Point } from "./slabs.ts";
import {
  dragPath,
  MOVE_SETTLE_MS,
  pathAlong,
  readLabel,
  type Shape,
  type Stroke,
} from "./strokes.ts";

export interface Plan {
  readonly from: Point;
  readonly direction: string;
  readonly path: readonly Point[];
}

export type Planned = { readonly plan: Plan } | { readonly unplanned: string };
export type Painted =
  { readonly plan: Plan; readonly stroke: Stroke } | { readonly unplanned: string };

const DIRECTIONS: readonly (Point & { name: string })[] = [
  { name: "down", x: 0, y: 1 },
  { name: "right", x: 1, y: 0 },
  { name: "left", x: -1, y: 0 },
  { name: "up", x: 0, y: -1 },
];
const STARTS_HERE = /^Concrete slab: \d+ glint$/;
const FREE_ROCK = /^Concrete slab: \d+ glint$|touch existing concrete/;
const PROBE_PX = 10;
const MAX_HOVER_READS = 6;
const SHOWN_ATTEMPTS = 12;
const START_AREA = { x: [300, 940], y: [150, 470], step: 24, centre: { x: 640, y: 385 } };

async function hoverVerdict(page: Cdp, at: Point): Promise<string | null> {
  await mouse(page, "mouseMoved", at);
  let last: string | null | undefined;
  for (let read = 0; read < MAX_HOVER_READS; read++) {
    await sleep(MOVE_SETTLE_MS);
    const text = await readLabel(page);
    if (text === last) return text;
    last = text;
  }
  return last ?? null;
}

function startPoints(): Point[] {
  const points: Point[] = [];
  for (let y = START_AREA.y[0]; y <= START_AREA.y[1]; y += START_AREA.step) {
    for (let x = START_AREA.x[0]; x <= START_AREA.x[1]; x += START_AREA.step) points.push({ x, y });
  }
  const away = (at: Point): number =>
    Math.hypot(at.x - START_AREA.centre.x, at.y - START_AREA.centre.y);
  return points.sort((a, b) => away(a) - away(b));
}

function probePoints(from: Point, direction: Point, shape: Shape): Point[] {
  const count = Math.floor((shape.steps * shape.stepPx) / PROBE_PX);
  return Array.from({ length: count }, (_, index) => ({
    x: from.x + direction.x * (index + 1) * PROBE_PX,
    y: from.y + direction.y * (index + 1) * PROBE_PX,
  }));
}

async function firstBlocked(page: Cdp, probes: readonly Point[]): Promise<string | undefined> {
  for (const at of probes) {
    const verdict = await hoverVerdict(page, at);
    if (verdict === null || !FREE_ROCK.test(verdict)) {
      return `${String(at.x)},${String(at.y)} ${verdict ?? "no label"}`;
    }
  }
  return undefined;
}

function summary(attempts: readonly string[]): string {
  const shown = attempts.slice(0, SHOWN_ATTEMPTS).join("; ");
  const more = attempts.length - SHOWN_ATTEMPTS;
  return more > 0 ? `${shown}; and ${String(more)} more` : shown;
}

export async function planStroke(page: Cdp, shape: Shape): Promise<Planned> {
  const attempts: string[] = [];
  for (const from of startPoints()) {
    await requireBattle(page);
    const verdict = await hoverVerdict(page, from);
    if (verdict === null || !STARTS_HERE.test(verdict)) {
      attempts.push(`start ${String(from.x)},${String(from.y)}: ${verdict ?? "no label"}`);
      continue;
    }
    for (const direction of DIRECTIONS) {
      const blocked = await firstBlocked(page, probePoints(from, direction, shape));
      if (blocked === undefined) {
        return {
          plan: { from, direction: direction.name, path: pathAlong(from, direction, shape) },
        };
      }
      attempts.push(
        `start ${String(from.x)},${String(from.y)} ${direction.name}: blocked at ${blocked}`,
      );
    }
  }
  return { unplanned: summary(attempts) };
}

export async function paintOneStroke(page: Cdp, shape: Shape): Promise<Painted> {
  const planned = await planStroke(page, shape);
  if ("unplanned" in planned) return planned;
  const stroke = await dragPath(page, planned.plan.from, planned.plan.path);
  return { plan: planned.plan, stroke };
}

export const describePlan = (plan: Plan): string =>
  `from ${String(plan.from.x)},${String(plan.from.y)} ${plan.direction}`;
