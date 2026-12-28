import type { EntityStore } from "./entities";

export const CourierLeg = { None: 0, Inbound: 1, Leaving: 2 } as const;

export function boardPassenger(store: EntityStore, courier: number, passenger: number): void {
  store.cargo[courier] = passenger;
  store.carriedBy[passenger] = courier;
}

export function passengerOf(store: EntityStore, courier: number): number {
  return store.cargo[courier];
}
