export function speedOfDef(speeds: Int32Array, def: number): number {
  if (def < 0 || def >= speeds.length) {
    throw new Error(`def ${String(def)} has no entry in the speed table`);
  }
  return speeds[def];
}
