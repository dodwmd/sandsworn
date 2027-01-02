import { planBuildOrder, planPlacements } from "./buildOrder";
import { planDefence, planDefenceResponse } from "./defence";
import { latchContact } from "./gate";
import { planHarvesterQueue, planHarvestOrders } from "./harvesting";
import { planProbe } from "./probe";
import { planSlabs } from "./slabs";
import type { AiCommand, AiMemory, AiPlan, AiSnapshot, EnemyConfig } from "./types";
import { planSurplusLaunch, planSurplusStocking } from "./surplus";
import { planWaveLaunch, planWaveStocking, sentUnitIds } from "./waves";
import { planWaveResponse } from "./waveResponse";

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
  const response = planWaveResponse(snapshot, config, probe.memory);
  const launch = planWaveLaunch(snapshot, config, tick, response.memory);
  const spending = firstNonEmpty(
    () => planHarvesterQueue(snapshot, config),
    () => planBuildOrder(snapshot, config),
    () => planSlabs(snapshot, config),
    () => probe.stocking,
    () => planWaveStocking(snapshot, config, launch),
    () => planSurplusStocking(snapshot, config, launch),
    () => planDefence(snapshot, config, probe.memory),
  );
  const attacks = [
    ...response.commands,
    ...probe.launch,
    ...launch.commands,
    ...planSurplusLaunch(snapshot, config, tick, launch),
  ];
  const defence = planDefenceResponse(snapshot, config, launch.state.memory, sentUnitIds(attacks));
  return {
    commands: [
      ...planPlacements(snapshot),
      ...planHarvestOrders(snapshot, config),
      ...spending,
      ...attacks,
      ...defence.commands,
    ],
    memory: defence.memory,
  };
}
