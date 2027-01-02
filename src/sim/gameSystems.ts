import type { GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";
import { loadDamageMultipliers } from "../data/damageMultipliers";
import damageMultipliersJson from "../data/damageMultipliers.json";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import { installCombat } from "./combat";
import { combatTable } from "./combatTable";
import { createDefLookup } from "./defs";
import { installEconomy } from "./economy";
import { economyTables } from "./economyTables";
import { installEnemyAi } from "./enemyAi";
import { installFog } from "./fogSystem";
import { footprintTable } from "./footprints";
import { installAutoHarvest } from "./autoHarvest";
import { installHarvesterRelief } from "./harvesterRelief";
import { installLifter } from "./lifter";
import { liftTable } from "./liftTable";
import { installFlight } from "./flight";
import { flierLookup } from "./fliers";
import { installMovement } from "./movement";
import { installOrderQueue } from "./orderQueueSystem";
import { installProduction } from "./production";
import { sightTable } from "./sight";
import { installStorm } from "./stormSystem";
import { stormScheduleOf } from "./stormSchedule";
import type { Sim } from "./tick";
import { defSpeedTable } from "./unitSpeeds";
import { installVictory } from "./victory";
import { installVibration } from "./vibrationEmitter";
import { installWyrms } from "./wyrm";
import { installWyrmDisturbance } from "./wyrmDisturbance";
import { warningRangeOf, wyrmTable } from "./wyrmParams";

export function installGameSystems(sim: Sim, data: GameData, level: LevelDef): void {
  const defs = createDefLookup(data);
  const footprints = footprintTable(data, defs);
  const speeds = defSpeedTable(data, defs);
  const isFlier = flierLookup(defs);
  installMovement(sim, speeds, footprints, isFlier);
  installFlight(sim, speeds, isFlier);
  installLifter(sim, liftTable(data), speeds, { footprints, isFlier });
  const rules = loadRules(rulesJson);
  const table = wyrmTable(data);
  installVibration(sim, table, rules.moveVibration);
  installWyrms(sim, table, warningRangeOf(level.wyrms.params));
  installWyrmDisturbance(sim, rules);
  installCombat(
    sim,
    combatTable(data, loadDamageMultipliers(damageMultipliersJson)),
    rules.assetAlert.cooldownTicks,
  );
  installVictory(sim);
  const ground = { footprints, isFlier };
  const economy = economyTables(data, defs, speeds);
  installEconomy(sim, economy, ground);
  installAutoHarvest(sim, economy, ground);
  installProduction(sim, defs, rules);
  installHarvesterRelief(sim, defs, rules.replacementHarvester);
  installStorm(
    sim,
    level.storms.map((storm) => stormScheduleOf(storm, sim.world.grid)),
    defs,
  );
  installEnemyAi(sim, {
    defs,
    data,
    level,
    slabCost: rules.slabCost,
    queueLimit: rules.queueLimit,
  });
  installOrderQueue(sim, { defs, limit: rules.orderQueueLimit, ground });
  installFog(sim, defs, sightTable(data));
}
