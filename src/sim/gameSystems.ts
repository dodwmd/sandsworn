import type { GameData } from "../data/loader";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import { createDefLookup } from "./defs";
import { installFog } from "./fogSystem";
import { footprintTable } from "./footprints";
import { installMovement } from "./movement";
import { installProduction } from "./production";
import { sightTable } from "./sight";
import type { Sim } from "./tick";
import { defSpeedTable } from "./unitSpeeds";

export function installGameSystems(sim: Sim, data: GameData): void {
  const defs = createDefLookup(data);
  const footprints = footprintTable(data, defs);
  installMovement(sim, defSpeedTable(data, defs), footprints);
  installProduction(sim, defs, loadRules(rulesJson));
  installFog(sim, defs, sightTable(data));
}
