import type { DefLookup } from "../sim/defs";
import type { Dispose } from "../ui/dom";
import { mountHudPanel, type HudView } from "../ui/hudPanel";
import type { HudRecord } from "./protocol";
import type { SimClient } from "./simClient";

type HudSource = Pick<SimClient, "hud" | "onHud">;

function nameOf(defs: DefLookup, def: number): string {
  return (defs.structureAt(def) ?? defs.unitAt(def))?.name ?? "Unknown";
}

function toView(hud: HudRecord, defs: DefLookup): HudView {
  const queue = hud.queue.map((entry) => ({
    id: entry.id,
    name: nameOf(defs, entry.def),
    progress: entry.progress,
    ready: entry.ready,
  }));
  return { ...hud, queue };
}

export function mountBattleHud(root: HTMLElement, source: HudSource, defs: DefLookup): Dispose {
  const panel = mountHudPanel(root);
  const show = (hud: HudRecord): void => {
    panel.update(toView(hud, defs));
  };
  if (source.hud) show(source.hud);
  const unsubscribe = source.onHud(show);
  return () => {
    unsubscribe();
    panel.dispose();
  };
}
