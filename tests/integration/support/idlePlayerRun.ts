import { Outcome } from "../../../src/sim/battle";
import { createSimFromInit } from "../../../src/worker/simFactory";

const PLAYER_SEAT = 0;
const ENEMY_SEAT = 1;
const PROBE_MAX_SIZE = 2;

export interface IdlePlayerRun {
  readonly firstEnemyShotTick: number | undefined;
  readonly firstDamageTick: number | undefined;
  readonly defeatTick: number | undefined;
  readonly humanCommands: number;
  readonly groupAttackTicks: readonly number[];
}

export function playIdlePlayer(factions: readonly string[], maxTicks: number): IdlePlayerRun {
  const init = { type: "init", level: "level-01", factions: [...factions], seed: 1 } as const;
  const sim = createSimFromInit(init);
  let firstEnemyShotTick: number | undefined;
  let firstDamageTick: number | undefined;
  let defeatTick: number | undefined;
  for (let tick = 0; tick < maxTicks && defeatTick === undefined; tick++) {
    const events = sim.step();
    const shot = events.some((e) => e.type === "unitFired" && e.owner === ENEMY_SEAT);
    if (shot) firstEnemyShotTick ??= tick;
    if (sim.world.battle.engaged[PLAYER_SEAT] === 1) firstDamageTick ??= tick;
    if (sim.world.battle.outcome === Outcome.Defeat) defeatTick = tick;
  }
  const groupAttackTicks = sim.generatedLog.flatMap(({ tick, command }) =>
    command.type === "attackMove" && command.unitIds.length > PROBE_MAX_SIZE ? [tick] : [],
  );
  return {
    firstEnemyShotTick,
    firstDamageTick,
    defeatTick,
    humanCommands: sim.log.length,
    groupAttackTicks,
  };
}
