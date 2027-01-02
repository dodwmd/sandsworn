/*
 * Numeric units for content definitions (all integers, no floats).
 * Values are stored as raw integers; converting thousandths to 16.16 fixed point is the consumer's job.
 * - speed, storm speed: thousandths of a tile per tick (1000 = 1 tile/tick)
 * - range, sight:       thousandths of a tile (3000 = 3 tiles)
 * - width, storm width, map, slab and footprint sizes: whole tiles
 * - glintFields.radius: whole tiles, a Chebyshev square: a tile belongs to the field when
 *                       max(|dx|, |dy|) <= radius from the field centre (not a circle)
 * - cooldown, buildTime, warnTicks, startTick, durationTicks, wave tick, waveGraceTicks:
 *                       simulation ticks, TICKS_PER_SECOND (src/shared/tickRate.ts) per second
 * - enemy.surplus:      bankThreshold in supplies; maxSpareUnits in units (1 to MAX_SPARE_UNITS)
 * - enemy.restraint:    homeRadius in whole tiles (1 to MAX_RESTRAINT_HOME_RADIUS), fallbackTick and
 *                       probe.tick in ticks (0 to MAX_RESTRAINT_TICK), defence.max in structures
 *                       (1 to MAX_RESTRAINT_DEFENCES)
 * - enemy.response:    retreatLossPercent in whole percent of a launched wave (1 to 100), defenceRadius
 *                       in whole tiles (1 to MAX_RESPONSE_RADIUS)
 * - harvest.rate:       resource units per tick; harvest.capacity, lift.capacity,
 *                       glintFields.amount: whole resource units / carried units
 * - harvest.capacity, harvest.rate, refine.unloadRate, refine.creditsPerUnit have the ceilings in limits.ts
 * - refine.unloadRate: carried units unloaded per tick; refine.creditsPerUnit: supplies per unit
 * - storm damage:       hit points per tick to anything inside the storm
 * - dir:                whole degrees, 0-359, the heading the storm travels: 0 east, 90 south (x grows east, y grows south)
 * - damage multipliers: integer per-mille per damage type and armour class (damageMultipliers.json)
 * - modifiers:          integer per-mille (1100 = 110%, 1000 = 100%)
 * - wyrm.* (unit def):  ranges and radius in thousandths of a tile, speeds in thousandths of a tile per tick,
 *                       devourCooldown in ticks a wyrm waits after resurfacing before it devours again,
 *                       submergeTicks in ticks a wyrm stays submerged after a devour,
 *                       respawnMinPlayerDistance in whole tiles (Chebyshev) from every player structure
 * - wyrms.params:       warningRange (required) in thousandths of a tile, 1000 to 100000
 * - cost, hp, damage, power: whole numbers
 */
import { z } from "zod";
import { expandRows } from "./mapRows";
import { STRUCTURE_MESH_KINDS, UNIT_MESH_KINDS } from "./meshKinds";
import { DEF_ID_PATTERN, MAX_DEF_ID_LENGTH } from "../shared/def-id";
import {
  MAX_BUILD_TIME,
  MAX_RESPONSE_RADIUS,
  MAX_RESTRAINT_DEFENCES,
  MAX_RESTRAINT_HOME_RADIUS,
  MAX_RESTRAINT_TICK,
  MAX_SPARE_UNITS,
  MAX_COST,
  MAX_GLINT_FIELD_AMOUNT,
  MAX_FOOTPRINT_SIDE,
  MAX_MAP_SIDE,
  MAX_WEAPON_COOLDOWN,
  MAX_WEAPON_RANGE,
  MAX_HP,
  MAX_STARTING_STRUCTURES_PER_SIDE,
  MAX_STARTING_UNITS_PER_ENTRY,
  MAX_WEAPON_DAMAGE,
  MAX_STORM_SPEED,
  MAX_STORM_TICKS,
  MAX_STORM_WIDTH,
  MAX_WARNING_RANGE,
  MAX_WYRM_DEVOUR_COOLDOWN,
  MAX_WYRM_DEVOUR_RANGE,
  MAX_WYRM_SUBMERGE_TICKS,
  MAX_WYRM_HUNT_RANGE,
  MAX_WYRM_ROAM_RADIUS,
  MAX_WYRM_SPEED,
  MIN_WARNING_RANGE,
  MIN_WYRM_HUNT_RANGE,
  MIN_WYRM_ROAM_RADIUS,
  MAX_UNLOAD_RATE,
  MAX_CREDITS_PER_UNIT,
  MAX_HARVEST_CAPACITY,
  MAX_HARVEST_RATE,
} from "./limits";

export const OPPOSITE_FACTION = "opposite";
const STARTING_UNIT_ROLES = ["harvester", "trooper"] as const;

export { MAP_LEGEND } from "./mapRows";

const nonEmpty = z.string().min(1);
const MAX_OBJECTIVE_TEXT = 60;
const COUNT_PLACEHOLDER = "{count}";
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
const mapSide = positive.max(MAX_MAP_SIDE);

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
  damage: positive.max(MAX_WEAPON_DAMAGE),
  damageType: DamageTypeSchema,
  range: positive.max(MAX_WEAPON_RANGE),
  cooldown: positive.max(MAX_WEAPON_COOLDOWN),
  targets: WeaponTargetListSchema,
});

export const FactionDefSchema = z.strictObject({
  id: DefIdSchema.refine((id) => id !== OPPOSITE_FACTION, {
    error: `${OPPOSITE_FACTION} is reserved for the enemy faction of a level`,
  }),
  name: nonEmpty,
  description: z.string(),
  playStyle: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb"),
  structures: idList,
  units: idList,
  modifiers: perMilleRecord,
  specialAbility: nonEmpty.optional(),
});

export const StructureDefSchema = z
  .strictObject({
    id: DefIdSchema,
    name: nonEmpty,
    footprint: z.strictObject({
      w: positive.max(MAX_FOOTPRINT_SIDE),
      h: positive.max(MAX_FOOTPRINT_SIDE),
    }),
    cost,
    buildTime,
    hp: hitPoints,
    armour: ArmourClassSchema,
    sight: count,
    power: signedInt,
    requires: idList,
    function: StructureFunctionSchema,
    produces: idList,
    refine: z
      .strictObject({
        unloadRate: positive.max(MAX_UNLOAD_RATE),
        creditsPerUnit: positive.max(MAX_CREDITS_PER_UNIT),
      })
      .optional(),
    weapon: WeaponDefSchema.optional(),
    factionOnly: DefIdSchema.optional(),
    mesh: z.enum(STRUCTURE_MESH_KINDS).optional(),
  })
  .refine((structure) => (structure.function === "refinery") === (structure.refine !== undefined), {
    error: "refine is required on refineries and forbidden on other structures",
    path: ["refine"],
  });

const WyrmBehaviorSchema = z.strictObject({
  roamSpeed: positive.max(MAX_WYRM_SPEED),
  huntSpeed: positive.max(MAX_WYRM_SPEED),
  huntRange: signedInt.min(MIN_WYRM_HUNT_RANGE).max(MAX_WYRM_HUNT_RANGE),
  devourRange: count.max(MAX_WYRM_DEVOUR_RANGE),
  roamRadius: signedInt.min(MIN_WYRM_ROAM_RADIUS).max(MAX_WYRM_ROAM_RADIUS),
  devourCooldown: positive.max(MAX_WYRM_DEVOUR_COOLDOWN),
  submergeTicks: positive.max(MAX_WYRM_SUBMERGE_TICKS),
  respawnMinPlayerDistance: count.max(MAX_MAP_SIDE),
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
  harvest: z
    .strictObject({
      capacity: positive.max(MAX_HARVEST_CAPACITY),
      rate: positive.max(MAX_HARVEST_RATE),
    })
    .optional(),
  lift: z.strictObject({ capacity: positive }).optional(),
  wyrm: WyrmBehaviorSchema.optional(),
  producedBy: idList,
  mesh: z.enum(UNIT_MESH_KINDS).optional(),
});

export const UnitDefSchema = UnitObjectSchema.refine(
  (unit) => (unit.class === "worm") === (unit.wyrm !== undefined),
  {
    error: "a unit has a wyrm block if and only if its class is worm",
    path: ["wyrm"],
  },
);

const TiledMapSchema = z
  .strictObject({ width: mapSide, height: mapSide, rows: z.array(z.string()) })
  .transform(expandRows);

const GeneratedMapSchema = z.strictObject({
  width: mapSide,
  height: mapSide,
  generator: nonEmpty,
  seed: signedInt,
});

const MapDefSchema = z.union([TiledMapSchema, GeneratedMapSchema]);

const idListPerFaction = z.union([idList, z.record(DefIdSchema, idList)]);

const SurplusDefSchema = z.strictObject({
  bankThreshold: count,
  maxSpareUnits: positive.max(MAX_SPARE_UNITS),
  units: idListPerFaction,
});

const RestraintDefSchema = z.strictObject({
  homeRadius: positive.max(MAX_RESTRAINT_HOME_RADIUS),
  fallbackTick: count.max(MAX_RESTRAINT_TICK),
  probe: z
    .strictObject({
      tick: count.max(MAX_RESTRAINT_TICK),
      units: z.union([idList.min(1), z.record(DefIdSchema, idList.min(1))]),
    })
    .optional(),
  defence: z
    .strictObject({ structure: DefIdSchema, max: positive.max(MAX_RESTRAINT_DEFENCES) })
    .optional(),
});

const ResponseDefSchema = z.strictObject({
  retreatLossPercent: positive.max(100),
  defenceRadius: positive.max(MAX_RESPONSE_RADIUS),
});

const EnemyDefSchema = z.strictObject({
  faction: DefIdSchema,
  start: point,
  buildOrder: idListPerFaction,
  waves: z.array(z.strictObject({ tick: count, units: idListPerFaction })),
  waveGraceTicks: count.optional(),
  surplus: SurplusDefSchema.optional(),
  restraint: RestraintDefSchema.optional(),
  response: ResponseDefSchema.optional(),
});

const SlabSchema = z.strictObject({ x: count, y: count, w: positive, h: positive });

const startingCount = positive.max(MAX_STARTING_UNITS_PER_ENTRY);

const StartingUnitSchema = z.union([
  z.strictObject({ role: z.enum(STARTING_UNIT_ROLES), count: startingCount }),
  z.strictObject({ unit: DefIdSchema, count: startingCount }),
]);

const StartingUnitsSchema = z.strictObject({
  player: z.array(StartingUnitSchema),
  enemy: z.array(StartingUnitSchema),
});

const StartingStructureSchema = z.strictObject({ structure: DefIdSchema, x: count, y: count });

const startingStructureList = z
  .array(StartingStructureSchema)
  .max(MAX_STARTING_STRUCTURES_PER_SIDE);

const StartingStructuresSchema = z.strictObject({
  player: startingStructureList,
  enemy: startingStructureList,
});

const GlintFieldSchema = z.strictObject({
  x: count,
  y: count,
  radius: positive,
  amount: positive.max(MAX_GLINT_FIELD_AMOUNT),
});

const WyrmsDefSchema = z.strictObject({
  count,
  spawn: z.array(point),
  params: z.strictObject({
    warningRange: signedInt.min(MIN_WARNING_RANGE).max(MAX_WARNING_RANGE),
  }),
});

const WinConditionSchema = z.enum(["destroy-all-enemy-structures"]);
const LoseConditionSchema = z.enum(["lose-all-player-structures"]);

const objectiveText = z.string().trim().min(1).max(MAX_OBJECTIVE_TEXT);
const ObjectiveSchema = z.strictObject({
  win: objectiveText,
  warnLast: objectiveText,
  countSeen: objectiveText.includes(COUNT_PLACEHOLDER),
  noneSpotted: objectiveText,
  noneStanding: objectiveText,
});

export const StormDefSchema = z.strictObject({
  warnTicks: count.max(MAX_STORM_TICKS),
  startTick: count.max(MAX_STORM_TICKS),
  durationTicks: positive.max(MAX_STORM_TICKS),
  dir: degrees,
  speed: positive.max(MAX_STORM_SPEED),
  width: positive.max(MAX_STORM_WIDTH),
  damage: count.max(MAX_HP),
});

export const LevelDefSchema = z.strictObject({
  id: DefIdSchema,
  name: nonEmpty,
  map: MapDefSchema,
  playerStart: point,
  startingSupplies: count,
  startingSlabs: z.array(SlabSchema),
  startingUnits: StartingUnitsSchema,
  startingStructures: StartingStructuresSchema,
  storms: z.array(StormDefSchema),
  enemy: EnemyDefSchema,
  glintFields: z.array(GlintFieldSchema),
  wyrms: WyrmsDefSchema,
  winCondition: WinConditionSchema,
  loseCondition: LoseConditionSchema,
  objective: ObjectiveSchema,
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

export type FactionDef = z.infer<typeof FactionDefSchema>;
export type StructureDef = z.infer<typeof StructureDefSchema>;
export type UnitDef = z.infer<typeof UnitDefSchema>;
export type WeaponDef = z.infer<typeof WeaponDefSchema>;
export type ObjectiveText = z.infer<typeof ObjectiveSchema>;
export type LevelDef = z.infer<typeof LevelDefSchema>;
export type StartingUnit = z.infer<typeof StartingUnitSchema>;
export type StartingStructure = z.infer<typeof StartingStructureSchema>;
export type StoryBeat = z.infer<typeof StoryBeatSchema>;
export type StormDef = z.infer<typeof StormDefSchema>;
