import { GlintMemory } from "./glintMemory";
import { SlabMemory } from "./slabMemory";

export class SnapshotMemory {
  readonly glint = new GlintMemory();
  readonly slabs = new SlabMemory();
}
