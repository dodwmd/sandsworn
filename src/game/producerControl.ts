import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { SelectionStore } from "../ui/selectionStore";
import { queueUnitCommands, type ProductionContext } from "./productionItems";
import type { GameCommand, SnapshotMessage } from "./protocol";
import { selectedProducer } from "./structureSelection";

export interface ProducerPorts {
  readonly context: ProductionContext;
  readonly selection: SelectionStore;
  readonly latest: () => SnapshotMessage | undefined;
  readonly submit: (commands: readonly GameCommand[]) => void;
}

export function queueOnSelected(ports: ProducerPorts, unitId: string, fillQueue: boolean): void {
  const { context, selection, latest, submit } = ports;
  const snapshot = latest();
  const producer = snapshot && selectedProducer(snapshot, selection, context.defs);
  if (!snapshot || !producer) return;
  const copies = fillQueue ? context.queueLimit : 1;
  const commands = queueUnitCommands(context, snapshot.hud, {
    producerId: producer.id,
    structure: producer.structure,
    unitId,
    copies,
  });
  if (commands.length > 0) submit(commands);
}

export function cancelQueued(submit: ProducerPorts["submit"], itemId: number): void {
  submit([{ type: "cancelQueue", player: LOCAL_PLAYER, itemId }]);
}
