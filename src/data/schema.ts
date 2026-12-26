/*
 * Numeric units for content definitions (all integers, no floats):
 * - speed:    thousandths of a tile per tick (1000 = 1 tile/tick)
 * - range:    thousandths of a tile (3000 = 3 tiles)
 * - sight:    whole tiles
 * - cooldown, buildTime, warnTicks, startTick: simulation ticks
 * - storm speed: thousandths of a tile per tick; width: whole tiles
 * - cost, hp, damage, power: whole numbers
 */
import { z } from "zod";

const id = z.string().min(1);
const idList = z.array(id);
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
    id,
    name: id,
    description: z.string(),
    playStyle: z.string(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb"),
    structures: idList,
    units: idList,
    modifiers: z.record(z.string(), z.number()),
    specialAbility: id.optional(),
  })
  .strict();

export const StructureDefSchema = z
  .object({
    id,
    name: id,
    footprint: z.object({ w: positive, h: positive }).strict(),
    cost: count,
    buildTime: count,
    hp: positive,
    power: z.number().int(),
    requires: idList,
    function: StructureFunctionSchema,
    produces: idList,
    weapon: WeaponDefSchema.optional(),
    factionOnly: id.optional(),
  })
  .strict();

export const UnitDefSchema = z
  .object({
    id,
    name: id,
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
  .object({ width: positive, height: positive, generator: id, seed: z.number().int() })
  .strict();

const MapDefSchema = z.union([TiledMapSchema, GeneratedMapSchema]);

const EnemyDefSchema = z
  .object({
    faction: id,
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
    params: z.record(z.string(), z.number()),
  })
  .strict();

export const LevelDefSchema = z
  .object({
    id,
    name: id,
    map: MapDefSchema,
    playerStart: point,
    startingSupplies: count,
    enemy: EnemyDefSchema,
    glintFields: z.array(GlintFieldSchema),
    wyrms: WyrmsDefSchema,
    winCondition: id,
    loseCondition: id,
    storyRefs: idList,
  })
  .strict();

export const StoryBeatSchema = z
  .object({
    id,
    levelId: id,
    factionId: id,
    kind: StoryBeatKindSchema,
    title: id,
    paragraphs: z.array(z.string().min(1)).min(1),
    speaker: id.optional(),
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
