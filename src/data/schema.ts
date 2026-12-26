/*
 * Numeric units for content definitions (all integers, no floats).
 * Values are stored as raw integers; converting thousandths to 16.16 fixed point is the consumer's job.
 * - speed, storm speed: thousandths of a tile per tick (1000 = 1 tile/tick)
 * - range, sight:       thousandths of a tile (3000 = 3 tiles)
 * - width, storm width, glintFields.radius, map and footprint sizes: whole tiles
 * - cooldown, buildTime, warnTicks, startTick, wave tick, waveGraceTicks: simulation ticks
 * - harvest.rate:       resource units per tick; harvest.capacity, lift.capacity,
 *                       glintFields.amount: whole resource units / carried units
 * - storm damage:       hit points per tick to anything inside the storm
 * - dir:                whole degrees, 0-359
 * - damage multipliers: integer per-mille per damage type and armour class (damageMultipliers.json)
 * - modifiers:          integer per-mille (1100 = 110%, 1000 = 100%)
 * - wyrm.* (unit def):  ranges and radius in thousandths of a tile, speeds in thousandths of a tile per tick,
 *                       devourCooldown in ticks between two devours by one wyrm
 * - wyrms.params:       warningRange in thousandths of a tile
 * - cost, hp, damage, power: whole numbers
 */
import { z } from "zod";
import { DEF_ID_PATTERN, MAX_DEF_ID_LENGTH } from "../shared/def-id";
import {
  MAX_BUILD_TIME,
  MAX_COST,
  MAX_HP,
  MAX_WYRM_DEVOUR_COOLDOWN,
  MAX_WYRM_DEVOUR_RANGE,
  MAX_WYRM_HUNT_RANGE,
  MAX_WYRM_ROAM_RADIUS,
  MAX_WYRM_SPEED,
  MIN_WYRM_HUNT_RANGE,
  MIN_WYRM_ROAM_RADIUS,
} from "./limits";

const nonEmpty = z.string().min(1);
export const DefIdSchema = z
  .string()
  .regex(
    DEF_ID_PATTERN,
    `id must be lowercase letters, digits and hyphens, start with a letter, at most ${String(MAX_DEF_ID_LENGTH)} characters`,
  );
const idList = z.array(DefIdSchema);
const signedInt = z.number().int();
const count = signedInt.nonnegative();
const positive = signedInt.positive();
const degrees = signedInt.min(0).lt(360);
const perMilleRecord = z.record(z.string(), signedInt);
const point = z.strictObject({ x: count, y: count });
const cost = count.max(MAX_COST);
const buildTime = count.max(MAX_BUILD_TIME);
const hitPoints = positive.max(MAX_HP);

export const StructureFunctionSchema = z.enum([
  "yard",
  "power",
  "refinery",
  "barracks",
  "factory",
  "airpad",
  "turret",
  "special",
]);
export const UnitClassSchema = z.enum(["infantry", "vehicle", "harvester", "air", "worm"]);
export const StoryBeatKindSchema = z.enum(["briefing", "debrief-win", "debrief-lose"]);
export const TerrainSchema = z.enum(["sand", "rock", "glint"]);
export const WeaponTargetSchema = z.enum(["ground", "air", "structure"]);
export const DamageTypeSchema = z.enum(["small-arms", "armour-piercing", "explosive"]);
export const ArmourClassSchema = z.enum(["light", "heavy", "fortified"]);

const WeaponTargetListSchema = z
  .array(WeaponTargetSchema)
  .min(1)
  .refine((targets) => new Set(targets).size === targets.length, {
    error: "targets must not contain duplicates",
  });

export const WeaponDefSchema = z.strictObject({
  damage: positive,
  damageType: DamageTypeSchema,
  range: positive,
  cooldown: positive,
  targets: WeaponTargetListSchema,
});

export const FactionDefSchema = z.strictObject({
  id: DefIdSchema,
  name: nonEmpty,
  description: z.string(),
  playStyle: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb"),
  structures: idList,
  units: idList,
  modifiers: perMilleRecord,
  specialAbility: nonEmpty.optional(),
});

export const StructureDefSchema = z.strictObject({
  id: DefIdSchema,
  name: nonEmpty,
  footprint: z.strictObject({ w: positive, h: positive }),
  cost,
  buildTime,
  hp: hitPoints,
  armour: ArmourClassSchema,
  sight: count,
  power: signedInt,
  requires: idList,
  function: StructureFunctionSchema,
  produces: idList,
  weapon: WeaponDefSchema.optional(),
  factionOnly: DefIdSchema.optional(),
});

const WyrmBehaviorSchema = z.strictObject({
  roamSpeed: positive.max(MAX_WYRM_SPEED),
  huntSpeed: positive.max(MAX_WYRM_SPEED),
  huntRange: signedInt.min(MIN_WYRM_HUNT_RANGE).max(MAX_WYRM_HUNT_RANGE),
  devourRange: count.max(MAX_WYRM_DEVOUR_RANGE),
  roamRadius: signedInt.min(MIN_WYRM_ROAM_RADIUS).max(MAX_WYRM_ROAM_RADIUS),
  devourCooldown: positive.max(MAX_WYRM_DEVOUR_COOLDOWN),
});

const UnitObjectSchema = z.strictObject({
  id: DefIdSchema,
  name: nonEmpty,
  class: UnitClassSchema,
  cost,
  buildTime,
  hp: hitPoints,
  armour: ArmourClassSchema,
  speed: count,
  sight: count,
  weapon: WeaponDefSchema.optional(),
  harvest: z.strictObject({ capacity: positive, rate: positive }).optional(),
  lift: z.strictObject({ capacity: positive }).optional(),
  wyrm: WyrmBehaviorSchema.optional(),
  producedBy: idList,
});

export const UnitDefSchema = UnitObjectSchema.refine(
  (unit) => (unit.class === "worm") === (unit.wyrm !== undefined),
  {
    error: "a unit has a wyrm block if and only if its class is worm",
    path: ["wyrm"],
  },
);

const TiledMapSchema = z
  .strictObject({ width: positive, height: positive, tiles: z.array(TerrainSchema) })
  .refine((m) => m.tiles.length === m.width * m.height, {
    error: "tiles length must equal width * height",
    path: ["tiles"],
  });

const GeneratedMapSchema = z.strictObject({
  width: positive,
  height: positive,
  generator: nonEmpty,
  seed: signedInt,
});

const MapDefSchema = z.union([TiledMapSchema, GeneratedMapSchema]);

const EnemyDefSchema = z.strictObject({
  faction: DefIdSchema,
  start: point,
  buildOrder: idList,
  waves: z.array(z.strictObject({ tick: count, units: idList })),
  waveGraceTicks: count.optional(),
});

const GlintFieldSchema = z.strictObject({ x: count, y: count, radius: positive, amount: positive });

const WyrmsDefSchema = z.strictObject({
  count,
  spawn: z.array(point),
  params: perMilleRecord,
});

export const LevelDefSchema = z.strictObject({
  id: DefIdSchema,
  name: nonEmpty,
  map: MapDefSchema,
  playerStart: point,
  startingSupplies: count,
  enemy: EnemyDefSchema,
  glintFields: z.array(GlintFieldSchema),
  wyrms: WyrmsDefSchema,
  winCondition: nonEmpty,
  loseCondition: nonEmpty,
  storyRefs: idList,
});

export const StoryBeatSchema = z.strictObject({
  id: DefIdSchema,
  levelId: DefIdSchema,
  factionId: DefIdSchema,
  kind: StoryBeatKindSchema,
  title: nonEmpty,
  paragraphs: z.array(z.string().min(1)).min(1),
  speaker: nonEmpty.optional(),
});

export const StormDefSchema = z.strictObject({
  warnTicks: count,
  startTick: count,
  dir: degrees,
  speed: positive,
  width: positive,
  damage: count,
});

export type FactionDef = z.infer<typeof FactionDefSchema>;
export type StructureDef = z.infer<typeof StructureDefSchema>;
export type UnitDef = z.infer<typeof UnitDefSchema>;
export type WeaponDef = z.infer<typeof WeaponDefSchema>;
export type LevelDef = z.infer<typeof LevelDefSchema>;
export type StoryBeat = z.infer<typeof StoryBeatSchema>;
export type StormDef = z.infer<typeof StormDefSchema>;
