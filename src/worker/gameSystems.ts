import type { GameData } from "../data/loader";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import { createDefLookup } from "../sim/defs";
import { installFog } from "../sim/fogSystem";
import { installMovement } from "../sim/movement";
import { installProduction } from "../sim/production";
import { sightTable } from "../sim/sight";
import type { Sim } from "../sim/tick";
import { defSpeedTable } from "../sim/unitSpeeds";

export function installGameSystems(sim: Sim, data: GameData): void {
  const defs = createDefLookup(data);
  installMovement(sim, defSpeedTable(data, defs));
  installProduction(sim, defs, loadRules(rulesJson));
  installFog(sim, defs, sightTable(data));
}
