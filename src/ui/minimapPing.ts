import type { WyrmEvent } from "./wyrmAlerts";

export interface MinimapPing {
  readonly x: number;
  readonly y: number;
  readonly expiresAtTick: number;
}

const PING_EVENTS: ReadonlySet<string> = new Set(["wyrmSign", "wyrmWarning"]);

const sameCell = (a: MinimapPing, b: MinimapPing): boolean =>
  Math.floor(a.x) === Math.floor(b.x) && Math.floor(a.y) === Math.floor(b.y);

function pingFor(event: WyrmEvent, expiresAtTick: number): MinimapPing | null {
  const { x, y } = event;
  if (!PING_EVENTS.has(event.type) || x === undefined || y === undefined) return null;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y, expiresAtTick } : null;
}

export function advancePings(
  pings: readonly MinimapPing[],
  events: readonly WyrmEvent[],
  pingTicks: number,
  tick: number,
): MinimapPing[] {
  const fresh = events.flatMap((event) => pingFor(event, tick + pingTicks) ?? []);
  const live = pings.filter(
    (ping) => tick < ping.expiresAtTick && !fresh.some((next) => sameCell(next, ping)),
  );
  return [...live, ...fresh.filter((ping, i) => fresh.findIndex((o) => sameCell(o, ping)) === i)];
}
