import { HUMAN, type HouseView } from "./houseView";

function nextToBuild(view: HouseView): string | undefined {
  return view.script.structures.find((id) => !view.requested.has(id));
}

function placeReady(view: HouseView, index: number): void {
  const structureId = view.defs.structureAt(index)?.id ?? "";
  const site = view.script.sites[structureId];
  view.sim.submit({ type: "placeStructure", player: HUMAN, structureId, ...site }, HUMAN);
}

export function buildStep(view: HouseView): void {
  const queue = view.structureQueue();
  const ready = queue.find((item) => item.ready);
  if (ready) {
    placeReady(view, ready.index);
    return;
  }
  const next = nextToBuild(view);
  if (queue.length > 0 || next === undefined) return;
  const cost = view.defs.structure(next)?.def.cost ?? Infinity;
  if (!view.affordable(cost)) return;
  view.commit(cost);
  view.requested.add(next);
  view.sim.submit({ type: "queueStructure", player: HUMAN, structureId: next }, HUMAN);
}
