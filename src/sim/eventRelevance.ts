import type { SimEvent } from "./world";

export interface EventLens {
  readonly player: number;
  readonly tileVisible: (x: number, y: number) => boolean;
  readonly entityVisible: (id: number) => boolean;
}

type WyrmHint = Readonly<{ type: "wyrmWarning"; assetId: number; owner: number }>;

export type PlayerEvent = SimEvent | WyrmHint;

type EventOf<T extends SimEvent["type"]> = Extract<SimEvent, { type: T }>;
type Rule<T extends SimEvent["type"]> = (
  event: EventOf<T>,
  lens: EventLens,
) => PlayerEvent | undefined;
type Rules = { readonly [T in SimEvent["type"]]: Rule<T> };

function everyone(event: SimEvent): SimEvent {
  return event;
}

function toOwnPlayer(
  event: EventOf<"commandRejected" | "structureReady">,
  lens: EventLens,
): SimEvent | undefined {
  return event.player === lens.player ? event : undefined;
}

function aboutVisibleEntity(
  event: EventOf<"unitLifted" | "unitDropped" | "buildComplete">,
  lens: EventLens,
): SimEvent | undefined {
  return lens.entityVisible(event.id) ? event : undefined;
}

function anyTileSeen(
  lens: EventLens,
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
): boolean {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (lens.tileVisible(x + dx, y + dy)) return true;
    }
  }
  return false;
}

function unitDeathSeen(
  event: EventOf<"unitDevoured" | "unitDied">,
  lens: EventLens,
): SimEvent | undefined {
  const seen = event.owner === lens.player || lens.tileVisible(event.x, event.y);
  return seen ? event : undefined;
}

function structureDeathSeen(
  event: EventOf<"structureDestroyed">,
  lens: EventLens,
): SimEvent | undefined {
  return event.owner === lens.player || anyTileSeen(lens, event) ? event : undefined;
}

function warningWithoutHiddenWyrm(
  event: EventOf<"wyrmWarning">,
  lens: EventLens,
): PlayerEvent | undefined {
  if (event.owner !== lens.player) return undefined;
  if (lens.tileVisible(event.x, event.y)) return event;
  return { type: "wyrmWarning", assetId: event.assetId, owner: event.owner };
}

const RULES: Rules = {
  wyrmWarning: warningWithoutHiddenWyrm,
  unitDevoured: unitDeathSeen,
  unitDied: unitDeathSeen,
  structureDestroyed: structureDeathSeen,
  unitLifted: aboutVisibleEntity,
  unitDropped: aboutVisibleEntity,
  buildComplete: aboutVisibleEntity,
  structureReady: toOwnPlayer,
  victory: everyone,
  defeat: everyone,
  commandRejected: toOwnPlayer,
};

function applyRule<T extends SimEvent["type"]>(
  event: EventOf<T>,
  lens: EventLens,
): PlayerEvent | undefined {
  return (RULES[event.type] as Rule<T>)(event, lens);
}

export function eventsForPlayer(events: readonly SimEvent[], lens: EventLens): PlayerEvent[] {
  return events.flatMap((event) => applyRule(event, lens) ?? []);
}
