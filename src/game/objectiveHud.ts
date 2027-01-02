import type { ObjectiveText } from "../data/schema";
import { mountObjectiveLine, type ObjectiveView } from "../ui/objectiveLine";
import type { Dispose } from "../ui/dom";
import { createEnemyStructureLedger, type StructureCounts } from "./enemyStructureLedger";
import type { SnapshotMessage } from "./protocol";

interface ObjectiveSource {
  onSnapshot(listener: (snapshot: SnapshotMessage) => void): Dispose;
}

export interface ObjectiveHudSetup {
  readonly text: ObjectiveText;
  readonly mapWidth: number;
}

function viewOf(text: ObjectiveText, counts: StructureCounts): ObjectiveView {
  const remaining = counts.enemy === 0 ? "none spotted yet" : `${String(counts.enemy)} seen`;
  return {
    objective: `${text.win}: ${remaining}`,
    warning: counts.own === 1 ? text.warnLast : "",
  };
}

export function mountObjectiveHud(
  root: HTMLElement,
  source: ObjectiveSource,
  setup: ObjectiveHudSetup,
): Dispose {
  const line = mountObjectiveLine(root);
  const ledger = createEnemyStructureLedger(setup.mapWidth);
  const stop = source.onSnapshot((snapshot) => {
    line.update(viewOf(setup.text, ledger.observe(snapshot)));
  });
  return () => {
    stop();
    line.dispose();
  };
}
