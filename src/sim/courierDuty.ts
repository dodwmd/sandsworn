import type { EntityStore } from "./entities";
import { isSameEntity, type EntityRef } from "./entityRef";

export const CourierLeg = { None: 0, Inbound: 1, Leaving: 2 } as const;

export function boardPassenger(store: EntityStore, courier: number, passenger: number): void {
  store.cargo[courier] = passenger;
  store.refineryGen[courier] = store.gen[passenger];
  store.carriedBy[passenger] = courier;
}

export function passengerOf(store: EntityStore, courier: number): EntityRef {
  return { id: store.cargo[courier], gen: store.refineryGen[courier] };
}

export function hasLivePassenger(store: EntityStore, courier: number): boolean {
  return isSameEntity(store, passengerOf(store, courier));
}

export function isCourier(store: EntityStore, lifterDef: number, id: number): boolean {
  return store.def[id] === lifterDef && store.timer[id] !== CourierLeg.None;
}
