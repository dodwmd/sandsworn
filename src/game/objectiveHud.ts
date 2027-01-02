import type { ObjectiveText } from "../data/objective";
import { mountObjectiveLine, type ObjectiveView } from "../ui/objectiveLine";
import type { Dispose } from "../ui/dom";
import {
  createEnemyStructureLedger,
  type LedgerSetup,
  type StructureCounts,
} from "./enemyStructureLedger";
import type { SnapshotMessage } from "./protocol";

interface ObjectiveSource {
  onSnapshot(listener: (snapshot: SnapshotMessage) => void): Dispose;
}

export interface ObjectiveHudSetup extends LedgerSetup {
  readonly text: ObjectiveText;
}

const NOTHING_SEEN: StructureCounts = { enemy: 0, own: 0, everSeen: false, ownPeak: 0 };

function remainingText(text: ObjectiveText, counts: StructureCounts): string {
  if (counts.enemy > 0) return text.countSeen.replace("{count}", String(counts.enemy));
  return counts.everSeen ? text.noneStanding : text.noneSpotted;
}

function viewOf(text: ObjectiveText, counts: StructureCounts): ObjectiveView {
  const downToOne = counts.own === 1 && counts.ownPeak >= 2;
  return {
    objective: `${text.win}: ${remainingText(text, counts)}`,
    warning: downToOne ? text.warnLast : "",
  };
}

export function mountObjectiveHud(
  root: HTMLElement,
  source: ObjectiveSource,
  setup: ObjectiveHudSetup,
): Dispose {
  const line = mountObjectiveLine(root);
  const ledger = createEnemyStructureLedger(setup);
  line.update(viewOf(setup.text, NOTHING_SEEN));
  const stop = source.onSnapshot((snapshot) => {
    line.update(viewOf(setup.text, ledger.observe(snapshot)));
  });
  return () => {
    stop();
    line.dispose();
  };
}
