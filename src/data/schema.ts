/*
 * Numeric units for content definitions (all integers, no floats).
 * The loader converts thousandths to 16.16 fixed point once, with integer maths.
 * - speed, storm speed: thousandths of a tile per tick (1000 = 1 tile/tick)
 * - range, sight:       thousandths of a tile (3000 = 3 tiles)
 * - width, storm width, glintFields.radius, map and footprint sizes: whole tiles
 * - cooldown, buildTime, warnTicks, startTick, wave tick: simulation ticks
 * - harvest.rate:       resource units per tick; harvest.capacity, lift.capacity,
 *                       glintFields.amount: whole resource units / carried units
 * - storm damage:       hit points per tick to anything inside the storm
 * - dir:                whole degrees, 0-359
 * - modifiers, wyrms.params: integer per-mille (1100 = 110%, 1000 = 100%)
 * - cost, hp, damage, power: whole numbers
 */
import { z } from "zod";

const nonEmpty = z.string().min(1);
const idList = z.array(nonEmpty);
const perMilleRecord = z.record(z.string(), z.number().int());
const count = z.number().int().nonnegative();
const positive = z.number().int().positive();
const point = z.object({ x: count, y: count }).strict();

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

export const WeaponDefSchema = z
  .object({
    damage: positive,
    range: positive,
    cooldown: positive,
    targets: WeaponTargetSchema,
  })
  .strict();

export const FactionDefSchema = z
  .object({
    id: nonEmpty,
    name: nonEmpty,
    description: z.string(),
    playStyle: z.string(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb"),
    structures: idList,
    units: idList,
    modifiers: perMilleRecord,
    specialAbility: nonEmpty.optional(),
  })
  .strict();

export const StructureDefSchema = z
  .object({
    id: nonEmpty,
    name: nonEmpty,
    footprint: z.object({ w: positive, h: positive }).strict(),
    cost: count,
    buildTime: count,
    hp: positive,
    power: z.number().int(),
    requires: idList,
    function: StructureFunctionSchema,
    produces: idList,
    weapon: WeaponDefSchema.optional(),
    factionOnly: nonEmpty.optional(),
  })
  .strict();

export const UnitDefSchema = z
  .object({
    id: nonEmpty,
    name: nonEmpty,
    class: UnitClassSchema,
    cost: count,
    buildTime: count,
    hp: positive,
    speed: count,
    sight: count,
    weapon: WeaponDefSchema.optional(),
    harvest: z.object({ capacity: positive, rate: positive }).strict().optional(),
    lift: z.object({ capacity: positive }).strict().optional(),
    producedBy: idList,
  })
  .strict();

const TiledMapSchema = z
  .object({ width: positive, height: positive, tiles: z.array(TerrainSchema) })
  .strict()
  .refine((m) => m.tiles.length === m.width * m.height, {
    error: "tiles length must equal width * height",
    path: ["tiles"],
  });

const GeneratedMapSchema = z
  .object({ width: positive, height: positive, generator: nonEmpty, seed: z.number().int() })
  .strict();

const MapDefSchema = z.union([TiledMapSchema, GeneratedMapSchema]);

const EnemyDefSchema = z
  .object({
    faction: nonEmpty,
    start: point,
    buildOrder: idList,
    waves: z.array(z.object({ tick: count, units: idList }).strict()),
  })
  .strict();

const GlintFieldSchema = z
  .object({ x: count, y: count, radius: positive, amount: positive })
  .strict();

const WyrmsDefSchema = z
  .object({
    count,
    spawn: z.array(point),
    params: perMilleRecord,
  })
  .strict();

export const LevelDefSchema = z
  .object({
    id: nonEmpty,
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
  })
  .strict();

export const StoryBeatSchema = z
  .object({
    id: nonEmpty,
    levelId: nonEmpty,
    factionId: nonEmpty,
    kind: StoryBeatKindSchema,
    title: nonEmpty,
    paragraphs: z.array(z.string().min(1)).min(1),
    speaker: nonEmpty.optional(),
  })
  .strict();

export const StormDefSchema = z
  .object({
    warnTicks: count,
    startTick: count,
    dir: z.number().int().min(0).lt(360),
    speed: positive,
    width: positive,
    damage: count,
  })
  .strict();

export type FactionDef = z.infer<typeof FactionDefSchema>;
export type StructureDef = z.infer<typeof StructureDefSchema>;
export type UnitDef = z.infer<typeof UnitDefSchema>;
export type WeaponDef = z.infer<typeof WeaponDefSchema>;
export type LevelDef = z.infer<typeof LevelDefSchema>;
export type StoryBeat = z.infer<typeof StoryBeatSchema>;
export type StormDef = z.infer<typeof StormDefSchema>;
