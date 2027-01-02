import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { mountAlertBanner } from "../ui/alertBanner";
import type { Dispose } from "../ui/dom";
import type { Point } from "../ui/minimap";
import type { SnapshotMessage } from "./protocol";
import type { SnapshotSource } from "./snapshotFeed";
import { createUnderAttackWatch } from "./underAttackWatch";

export interface UnderAttackPorts {
  readonly root: HTMLElement;
  readonly snapshots: SnapshotSource;
  setPings(cells: readonly Point[]): void;
  jumpTo(cell: Point): void;
}

export function mountUnderAttackView(ports: UnderAttackPorts): Dispose {
  const pingTicks = loadRules(rulesJson).assetAlert.minimapPingTicks;
  const watch = createUnderAttackWatch(LOCAL_PLAYER, pingTicks);
  let target: Point | null = null;
  const banner = mountAlertBanner(ports.root, () => {
    if (target) ports.jumpTo(target);
  });
  const stop = ports.snapshots.onSnapshot((snapshot: SnapshotMessage) => {
    const seen = watch.observe(snapshot);
    target = seen.target;
    banner.show(seen.text);
    ports.setPings(seen.pings);
  });
  return () => {
    stop();
    banner.dispose();
  };
}
