import { planBuildOrder, planPlacements } from "./buildOrder";
import { planHarvesterQueue, planHarvestOrders } from "./harvesting";
import type { AiCommand, AiSnapshot, EnemyConfig } from "./types";
import { planWaveLaunch, planWaveStocking } from "./waves";

function firstNonEmpty(...plans: (() => AiCommand[])[]): AiCommand[] {
  for (const plan of plans) {
    const commands = plan();
    if (commands.length > 0) return commands;
  }
  return [];
}

export function planEnemyCommands(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
): AiCommand[] {
  const spending = firstNonEmpty(
    () => planHarvesterQueue(snapshot, config),
    () => planBuildOrder(snapshot, config),
    () => planWaveStocking(snapshot, config, tick),
  );
  return [
    ...planPlacements(snapshot),
    ...planHarvestOrders(snapshot, config),
    ...spending,
    ...planWaveLaunch(snapshot, config, tick),
  ];
}
