import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { Dispose } from "../ui/dom";
import { mountHudPanel, type HudView } from "../ui/hudPanel";
import { mountProductionMenu } from "../ui/productionMenu";
import { producerFor, productionItems, type ProductionContext } from "./productionItems";
import type { GameCommand, HudRecord, SnapshotMessage } from "./protocol";
import { createRejectNotice } from "./rejectNotice";
import type { SimClient } from "./simClient";

type HudSource = Pick<SimClient, "hud" | "onHud" | "onSnapshot">;

export interface BattleHudContext extends ProductionContext {
  submit(commands: readonly GameCommand[]): void;
}

function nameOf(context: ProductionContext, def: number): string {
  const { defs } = context;
  return (defs.structureAt(def) ?? defs.unitAt(def))?.name ?? "Unknown";
}

function toView(hud: HudRecord, context: ProductionContext): HudView {
  const queue = hud.queue.map((entry) => ({
    id: entry.id,
    name: nameOf(context, entry.def),
    progress: entry.progress,
    ready: entry.ready,
  }));
  return { ...hud, queue };
}

export function mountBattleHud(
  root: HTMLElement,
  source: HudSource,
  context: BattleHudContext,
): Dispose {
  let latest: SnapshotMessage | undefined;
  let latestHud: HudRecord | undefined;
  const notice = createRejectNotice(LOCAL_PLAYER);
  const panel = mountHudPanel(root, (itemId) => {
    context.submit([{ type: "cancelQueue", player: LOCAL_PLAYER, itemId }]);
  });
  const menu = mountProductionMenu(root, (unitId) => {
    const producerId = latest && latestHud && producerFor(context, latestHud, latest, unitId);
    if (producerId === undefined) return;
    context.submit([{ type: "queueUnit", player: LOCAL_PLAYER, producerId, unitId }]);
  });
  const show = (hud: HudRecord): void => {
    latestHud = hud;
    panel.update(toView(hud, context));
    if (latest) menu.update(productionItems(context, hud, latest));
  };
  const unsubscribeSnapshot = source.onSnapshot((snapshot) => {
    latest = snapshot;
    panel.notify(notice.observe(snapshot));
  });
  if (source.hud) show(source.hud);
  const unsubscribe = source.onHud(show);
  return () => {
    unsubscribe();
    unsubscribeSnapshot();
    menu.dispose();
    panel.dispose();
  };
}
