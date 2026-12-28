import type { SimEvent } from "./world";

export interface EventLens {
  readonly player: number;
  readonly tileVisible: (x: number, y: number) => boolean;
  readonly entityVisible: (id: number) => boolean;
}

type EventOf<T extends SimEvent["type"]> = Extract<SimEvent, { type: T }>;
type Rule<T extends SimEvent["type"]> = (
  event: EventOf<T>,
  lens: EventLens,
) => SimEvent | undefined;
type Rules = { readonly [T in SimEvent["type"]]: Rule<T> };

function everyone(event: SimEvent): SimEvent {
  return event;
}

function toRejectedPlayer(
  event: EventOf<"commandRejected">,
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

function atSeenSite(
  event: EventOf<"unitDevoured" | "unitDied" | "structureDestroyed">,
  lens: EventLens,
): SimEvent | undefined {
  const seen = event.owner === lens.player || lens.tileVisible(event.x, event.y);
  return seen ? event : undefined;
}

function redactedWarning(event: EventOf<"wyrmWarning">, lens: EventLens): SimEvent | undefined {
  if (event.owner !== lens.player) return undefined;
  const { x, y } = event;
  const seen = x !== undefined && y !== undefined && lens.tileVisible(x, y);
  return seen ? event : { type: "wyrmWarning", assetId: event.assetId, owner: event.owner };
}

const RULES: Rules = {
  wyrmWarning: redactedWarning,
  unitDevoured: atSeenSite,
  unitDied: atSeenSite,
  structureDestroyed: atSeenSite,
  unitLifted: aboutVisibleEntity,
  unitDropped: aboutVisibleEntity,
  buildComplete: aboutVisibleEntity,
  victory: everyone,
  defeat: everyone,
  commandRejected: toRejectedPlayer,
};

function applyRule<T extends SimEvent["type"]>(
  event: EventOf<T>,
  lens: EventLens,
): SimEvent | undefined {
  return (RULES[event.type] as Rule<T>)(event, lens);
}

export function eventsForPlayer(events: readonly SimEvent[], lens: EventLens): SimEvent[] {
  return events.flatMap((event) => applyRule(event, lens) ?? []);
}
