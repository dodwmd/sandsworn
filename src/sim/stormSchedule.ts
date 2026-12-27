import type { StormDef } from "../data/schema";
import { fmul, fromInt, ONE } from "./fixed";
import type { StormSchedule } from "./storm";
import { cosDegrees, sinDegrees } from "./trig";

const THOUSANDTHS_PER_TILE = 1000;

export interface MapSize {
  readonly width: number;
  readonly height: number;
}

interface Heading {
  readonly x: number;
  readonly y: number;
}

function cornerProjections(heading: Heading, map: MapSize): number[] {
  const lastX = fromInt(map.width - 1);
  const lastY = fromInt(map.height - 1);
  return [0, lastX].flatMap((x) => [0, lastY].map((y) => fmul(x, heading.x) + fmul(y, heading.y)));
}

export function stormScheduleOf(def: StormDef, map: MapSize): StormSchedule {
  const heading = { x: cosDegrees(def.dir), y: sinDegrees(def.dir) };
  return {
    startTick: def.startTick,
    warningTicks: def.warnTicks,
    durationTicks: def.durationTicks,
    unitDirection: heading,
    speed: Math.floor((def.speed * ONE) / THOUSANDTHS_PER_TILE),
    startOffset: Math.min(...cornerProjections(heading, map)),
    width: fromInt(def.width),
    damagePerTick: def.damage,
  };
}
