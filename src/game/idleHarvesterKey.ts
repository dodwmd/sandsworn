import { IDLE_HARVESTER_KEY } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";
import type { SelectionStore } from "../ui/selectionStore";
import { idleHarvesterIds, nextIdleHarvester } from "./idleHarvesters";
import type { SnapshotMessage } from "./protocol";
import type { UnitDefLookup } from "./unitDefLookup";

export interface IdleHarvesterKeyPorts {
  readonly selection: SelectionStore;
  readonly unitDefOf: UnitDefLookup;
  latest(): SnapshotMessage | undefined;
  overlayOpen(): boolean;
  centre(position: { readonly x: number; readonly y: number }): void;
}

export function bindIdleHarvesterKey(ports: IdleHarvesterKeyPorts): Dispose {
  let lastPicked: number | undefined;
  const pickNext = (): void => {
    if (ports.overlayOpen()) return;
    const snapshot = ports.latest();
    if (!snapshot) return;
    const id = nextIdleHarvester(idleHarvesterIds(snapshot, ports.unitDefOf), lastPicked);
    if (id === undefined) return;
    lastPicked = id;
    const row = snapshot.entities.id.indexOf(id);
    ports.selection.set([id]);
    ports.centre({ x: snapshot.entities.x[row], y: snapshot.entities.y[row] });
  };
  return bindHotkeys(window, new Map([[IDLE_HARVESTER_KEY, pickNext]]));
}
