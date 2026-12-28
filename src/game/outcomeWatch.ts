import type { Outcome } from "../ui/outcome";
import type { SnapshotMessage } from "./protocol";

export type OutcomeWatch = (snapshot: SnapshotMessage) => void;

function outcomeFor(snapshot: SnapshotMessage, player: number): Outcome | undefined {
  for (const event of snapshot.events) {
    if (event.player !== player) continue;
    if (event.type === "victory" || event.type === "defeat") return event.type;
  }
  return undefined;
}

export function createOutcomeWatch(
  player: number,
  onOutcome: (outcome: Outcome) => void,
): OutcomeWatch {
  let reported = false;
  return (snapshot) => {
    if (reported) return;
    const outcome = outcomeFor(snapshot, player);
    if (outcome === undefined) return;
    reported = true;
    onOutcome(outcome);
  };
}
