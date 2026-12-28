import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder } from "../sim/defs";
import { mountHudPanel, type HudQueueView, type HudView } from "../ui/hudPanel";
import type { Dispose } from "../ui/dom";
import type { HudQueueEntry, HudRecord } from "./protocol";
import type { SimClient } from "./simClient";

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

type HudSource = Pick<SimClient, "onHud">;

const EMPTY_HUD: HudRecord = {
  supplies: 0,
  committed: 0,
  powerProduced: 0,
  powerUsed: 0,
  queue: [],
};

function nameResolver(source: DefSource): (def: number) => string {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def) => (def < 0 ? undefined : ordered.at(def))?.def.name ?? "Unknown";
}

function toView(hud: HudRecord, nameOf: (def: number) => string): HudView {
  const queue = hud.queue.map((entry: HudQueueEntry): HudQueueView => ({
    id: entry.id,
    name: nameOf(entry.def),
    progress: entry.progress,
    ready: entry.ready,
  }));
  return { ...hud, queue };
}

export function mountBattleHud(root: HTMLElement, source: HudSource, defs: DefSource): Dispose {
  const nameOf = nameResolver(defs);
  const panel = mountHudPanel(root);
  panel.update(toView(EMPTY_HUD, nameOf));
  const unsubscribe = source.onHud((hud) => {
    panel.update(toView(hud, nameOf));
  });
  return () => {
    unsubscribe();
    panel.dispose();
  };
}
