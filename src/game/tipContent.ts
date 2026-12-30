import type { FactionDef, StructureDef, UnitDef } from "../data/schema";
import { EXPLORED, HIDDEN } from "../shared/fogState";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { GLINT_CODE } from "../sim/terrain";
import { panelLines } from "../ui/selectionPanel";
import { glintAt, UNKNOWN_GLINT, type GlintLedger } from "./glintLedger";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import { unitPanel } from "./selectionView";
import type { StructureDefLookup } from "./structureDefLookup";
import type { UnitDefLookup } from "./unitDefLookup";

export interface TipSources {
  readonly snapshot: SnapshotMessage;
  readonly level: LevelTerrain;
  readonly glint: GlintLedger;
  readonly unitDefOf: UnitDefLookup;
  readonly structureDefOf: StructureDefLookup;
  readonly factionOf: (owner: number) => FactionDef | undefined;
}

export type TipLines = readonly string[];

export type HoverTarget =
  | { readonly kind: "entity"; readonly id: number }
  | { readonly kind: "cell"; readonly x: number; readonly y: number };

const ROCK_CODE = 1;

function terrainName(level: LevelTerrain, index: number): string {
  if (level.slab[index] === 1) return "Slab";
  return level.terrain[index] === ROCK_CODE ? "Rock" : "Sand";
}

function glintLines(glint: GlintLedger, x: number, y: number, seen: boolean): TipLines {
  const amount = glintAt(glint, x, y);
  if (amount === UNKNOWN_GLINT) return ["Glint"];
  return seen ? [`Glint: ${String(amount)}`] : [`Glint: ${String(amount)}`, "Last seen"];
}

function cellLines(sources: TipSources, x: number, y: number): TipLines | undefined {
  const { level, snapshot, glint } = sources;
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return undefined;
  const index = y * level.width + x;
  const fog = snapshot.vis.length === 0 ? undefined : snapshot.vis[index];
  if (fog === HIDDEN) return undefined;
  const carriesGlint = level.terrain[index] === GLINT_CODE && level.slab[index] === 0;
  if (carriesGlint) return glintLines(glint, x, y, fog !== EXPLORED);
  return [terrainName(level, index)];
}

const sideLine = (owner: number): string => (owner === LOCAL_PLAYER ? "Yours" : "Enemy");

function unitLines(sources: TipSources, row: number, def: UnitDef): TipLines {
  const { snapshot } = sources;
  const owner = ownerFromWire(snapshot.entities.owner[row]);
  if (def.wyrm !== undefined) return [def.name, `Health ${String(snapshot.entities.hp[row])}`];
  const faction = sources.factionOf(owner);
  if (!faction) return [def.name];
  const [name, health, ...rest] = panelLines({
    count: 1,
    unit: unitPanel(snapshot, row, def, faction),
  });
  return owner === LOCAL_PLAYER
    ? [name, sideLine(owner), health, ...rest]
    : [name, sideLine(owner), health];
}

function powerLines(def: StructureDef): TipLines {
  if (def.power === 0) return [];
  return [def.power > 0 ? `Power +${String(def.power)}` : `Power ${String(def.power)}`];
}

function queueLines(sources: TipSources, id: number): TipLines {
  const length = sources.snapshot.hud.queue.filter((entry) => entry.producer === id).length;
  return length === 0 ? [] : [`Queue: ${String(length)}`];
}

function structureLines(sources: TipSources, row: number, def: StructureDef): TipLines {
  const { entities } = sources.snapshot;
  const owner = ownerFromWire(entities.owner[row]);
  const queue = owner === LOCAL_PLAYER ? queueLines(sources, entities.id[row]) : [];
  return [
    def.name,
    sideLine(owner),
    `Health ${String(entities.hp[row])} / ${String(def.hp)}`,
    ...queue,
    ...powerLines(def),
  ];
}

function entityLines(sources: TipSources, id: number): TipLines | undefined {
  const { entities } = sources.snapshot;
  const row = entities.id.indexOf(id);
  if (row < 0) return undefined;
  const unit = sources.unitDefOf(entities.def[row], entities.kind[row]);
  if (unit) return unitLines(sources, row, unit);
  const structure = sources.structureDefOf(entities.def[row], entities.kind[row]);
  return structure && structureLines(sources, row, structure);
}

export function tipFor(target: HoverTarget, sources: TipSources): TipLines | undefined {
  if (target.kind === "entity") return entityLines(sources, target.id);
  return cellLines(sources, target.x, target.y);
}
