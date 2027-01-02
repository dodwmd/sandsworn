import { planBuildOrder, planPlacements } from "./buildOrder";
import { planDefence } from "./defence";
import { latchContact } from "./gate";
import { planHarvesterQueue, planHarvestOrders } from "./harvesting";
import { planProbe } from "./probe";
import { planSlabs } from "./slabs";
import type { AiCommand, AiMemory, AiPlan, AiSnapshot, EnemyConfig } from "./types";
import { planSurplusLaunch, planSurplusStocking } from "./surplus";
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
  memory: AiMemory,
): AiPlan {
  const probe = planProbe(snapshot, config, tick, latchContact(snapshot, config, tick, memory));
  const launch = planWaveLaunch(snapshot, config, tick, probe.memory);
  const spending = firstNonEmpty(
    () => planHarvesterQueue(snapshot, config),
    () => planBuildOrder(snapshot, config),
    () => planSlabs(snapshot, config),
    () => probe.stocking,
    () => planWaveStocking(snapshot, config, launch),
    () => planSurplusStocking(snapshot, config, launch),
    () => planDefence(snapshot, config, probe.memory),
  );
  return {
    commands: [
      ...planPlacements(snapshot),
      ...planHarvestOrders(snapshot, config),
      ...spending,
      ...probe.launch,
      ...launch.commands,
      ...planSurplusLaunch(snapshot, config, tick, launch),
    ],
    memory: launch.state.memory,
  };
}
