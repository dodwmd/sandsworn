import { describe, expect, it } from "vitest";
import factionsJson from "../../src/data/factions.json";
import { FactionDefSchema } from "../../src/data/schema";
import type { FactionCard } from "../../src/ui/faction-select";

const SHARED_STRUCTURES = ["yard", "power", "refinery", "barracks", "factory", "turret"];
const SHARED_UNITS = ["infantry", "scout-buggy", "medium-tank", "artillery", "harvester", "lifter"];
const MODIFIER_KEYS = ["buildSpeed", "harvestRate", "unitSpeed", "unitCost", "unitHealth"];
const DENYLIST = [
  "atreides",
  "harkonnen",
  "fremen",
  "arrakis",
  "arrakeen",
  "spice",
  "melange",
  "sardaukar",
  "ornithopter",
  "carryall",
  "sandworm",
  "shai-hulud",
  "stillsuit",
  "kwisatz",
  "bene gesserit",
  "mentat",
  "padishah",
  "dune",
];

interface Faction {
  id: string;
  name: string;
  description: string;
  playStyle: string;
  color: string;
  structures: string[];
  units: string[];
  modifiers: Record<string, number>;
}

const factions: Faction[] = factionsJson;
const byId = (id: string): Faction => {
  const found = factions.find((f) => f.id === id);
  if (!found) throw new Error(`missing faction ${id}`);
  return found;
};
const allIds = (f: Faction): string[] => [...f.structures, ...f.units];
const isOwn = (f: Faction, entry: string): boolean => new RegExp(`^${f.id}-`).test(entry);
const uniqueIds = (f: Faction): string[] => allIds(f).filter((entry) => isOwn(f, entry));
const modifier = (id: string, key: string): number => byId(id).modifiers[key] ?? Number.NaN;

describe("factions.json", () => {
  it("has exactly meridian and tessarine with the canonical names", () => {
    expect(factions.map((f) => f.id)).toEqual(["meridian", "tessarine"]);
    expect(byId("meridian").name).toBe("The Meridian Combine");
    expect(byId("tessarine").name).toBe("The Tessarine Clans");
  });

  it("has unique ids within each list", () => {
    for (const f of factions) {
      expect(new Set(f.structures).size).toBe(f.structures.length);
      expect(new Set(f.units).size).toBe(f.units.length);
    }
  });

  it("includes every shared role in both houses", () => {
    for (const f of factions) {
      expect(f.structures).toEqual(expect.arrayContaining(SHARED_STRUCTURES));
      expect(f.units).toEqual(expect.arrayContaining(SHARED_UNITS));
    }
  });

  it("gives each house at least 3 unique ids with no overlap", () => {
    const meridian = uniqueIds(byId("meridian"));
    const tessarine = uniqueIds(byId("tessarine"));
    expect(meridian.length).toBeGreaterThanOrEqual(3);
    expect(tessarine.length).toBeGreaterThanOrEqual(3);
    expect(new Set([...meridian, ...tessarine]).size).toBe(meridian.length + tessarine.length);
  });

  it("uses only shared roles or own-prefixed ids", () => {
    const shared = new Set<string>([...SHARED_STRUCTURES, ...SHARED_UNITS]);
    for (const f of factions) {
      const strays = allIds(f).filter((entry) => !shared.has(entry) && !isOwn(f, entry));
      expect(strays).toEqual([]);
    }
  });

  it("uses the same modifier keys in both houses", () => {
    for (const f of factions) {
      expect(new Set(Object.keys(f.modifiers))).toEqual(new Set(MODIFIER_KEYS));
    }
  });

  it("makes the Tessarine fast, cheap and light and the Meridian slow and armoured", () => {
    expect(modifier("tessarine", "unitSpeed")).toBeGreaterThan(modifier("meridian", "unitSpeed"));
    expect(modifier("meridian", "unitHealth")).toBeGreaterThan(modifier("tessarine", "unitHealth"));
    expect(modifier("tessarine", "unitCost")).toBeLessThan(modifier("meridian", "unitCost"));
  });

  it("never gives two houses identical modifiers", () => {
    expect(byId("meridian").modifiers).not.toEqual(byId("tessarine").modifiers);
  });

  it("uses distinct #rrggbb colours", () => {
    for (const f of factions) expect(f.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(byId("meridian").color.toLowerCase()).not.toBe(byId("tessarine").color.toLowerCase());
  });

  it("satisfies FactionCard", () => {
    const cards: FactionCard[] = factions;
    for (const card of cards) {
      expect(card.description.length).toBeGreaterThan(0);
      expect(card.playStyle.length).toBeGreaterThan(0);
    }
  });

  it("validates against FactionDefSchema without a specialAbility", () => {
    for (const f of factions) {
      expect(FactionDefSchema.parse(f).specialAbility).toBeUndefined();
    }
  });

  it("contains no denylisted franchise terms", () => {
    const text = JSON.stringify(factionsJson).toLowerCase();
    expect(DENYLIST.filter((term) => text.includes(term))).toEqual([]);
  });
});
