import { anyTileIn } from "./footprintTiles";
import type { SimEvent } from "./world";

export interface EventLens {
  readonly player: number;
  readonly tileVisible: (x: number, y: number) => boolean;
  readonly entityVisible: (id: number) => boolean;
}

type WyrmHint = Readonly<{ type: "wyrmWarning"; assetId: number; owner: number }>;

type MuzzleOnly = Readonly<{
  type: "unitFired";
  id: number;
  owner: number;
  x: number;
  y: number;
}>;
type ImpactOnly = Readonly<{
  type: "unitFired";
  owner: number;
  targetX: number;
  targetY: number;
}>;

export type PlayerEvent = SimEvent | WyrmHint | MuzzleOnly | ImpactOnly;

type EventOf<T extends SimEvent["type"]> = Extract<SimEvent, { type: T }>;
type Rule<T extends SimEvent["type"]> = (
  event: EventOf<T>,
  lens: EventLens,
) => PlayerEvent | undefined;
type Rules = { readonly [T in SimEvent["type"]]: Rule<T> };

function everyone(event: SimEvent): SimEvent {
  return event;
}

function slabSeen(event: EventOf<"slabPlaced">, lens: EventLens): SimEvent | undefined {
  return event.player === lens.player || lens.tileVisible(event.x, event.y) ? event : undefined;
}

function toOwnPlayer(
  event: EventOf<"commandRejected" | "structureReady" | "queueSkipped">,
  lens: EventLens,
): SimEvent | undefined {
  return event.player === lens.player ? event : undefined;
}

function aboutVisibleEntity(
  event: EventOf<"unitLifted" | "unitDropped" | "buildComplete" | "harvesterDelivered">,
  lens: EventLens,
): SimEvent | undefined {
  return lens.entityVisible(event.id) ? event : undefined;
}

function ownerOrTileSeen(
  event: EventOf<"unitDevoured" | "unitDied" | "courierLeft" | "assetAttacked">,
  lens: EventLens,
): SimEvent | undefined {
  const seen = event.owner === lens.player || lens.tileVisible(event.x, event.y);
  return seen ? event : undefined;
}

function toOwner(event: EventOf<"unitStormed">, lens: EventLens): SimEvent | undefined {
  return event.owner === lens.player ? event : undefined;
}

function shotSeen(event: EventOf<"unitFired">, lens: EventLens): PlayerEvent | undefined {
  const { id, owner, x, y, targetX, targetY } = event;
  const shooterSeen = owner === lens.player || lens.tileVisible(Math.floor(x), Math.floor(y));
  const targetSeen = lens.tileVisible(Math.floor(targetX), Math.floor(targetY));
  if (shooterSeen && targetSeen) return event;
  if (shooterSeen) return { type: "unitFired", id, owner, x, y };
  return targetSeen ? { type: "unitFired", owner, targetX, targetY } : undefined;
}

function footprintSeen(
  event: EventOf<"structureDestroyed" | "structureSold">,
  lens: EventLens,
): SimEvent | undefined {
  return event.owner === lens.player || anyTileIn(event, lens.tileVisible) ? event : undefined;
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
  unitDevoured: ownerOrTileSeen,
  unitDied: ownerOrTileSeen,
  unitStormed: toOwner,
  courierLeft: ownerOrTileSeen,
  assetAttacked: ownerOrTileSeen,
  structureDestroyed: footprintSeen,
  structureSold: footprintSeen,
  unitFired: shotSeen,
  unitLifted: aboutVisibleEntity,
  unitDropped: aboutVisibleEntity,
  buildComplete: aboutVisibleEntity,
  harvesterDelivered: aboutVisibleEntity,
  structureReady: toOwnPlayer,
  slabPlaced: slabSeen,
  victory: everyone,
  defeat: everyone,
  commandRejected: toOwnPlayer,
  queueSkipped: toOwnPlayer,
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
