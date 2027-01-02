import type { DefLookup } from "../sim/defs";
import { trainsUnits } from "../sim/trainsUnits";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export interface ProducerHint {
  observe(snapshot: SnapshotMessage, producerSelected: boolean): string;
}

function ownProducerName(
  snapshot: SnapshotMessage,
  defs: DefLookup,
  player: number,
): string | undefined {
  const { owner, def } = snapshot.entities;
  for (let row = 0; row < def.length; row++) {
    const structure = ownerFromWire(owner[row]) === player ? defs.structureAt(def[row]) : undefined;
    if (structure && trainsUnits(structure)) return structure.name;
  }
  return undefined;
}

export function createProducerHint(defs: DefLookup, player: number): ProducerHint {
  let hasSelectedOne = false;
  return {
    observe(snapshot, producerSelected) {
      hasSelectedOne ||= producerSelected;
      if (hasSelectedOne) return "";
      const name = ownProducerName(snapshot, defs, player);
      return name === undefined ? "" : `Select your ${name} to train units`;
    },
  };
}
