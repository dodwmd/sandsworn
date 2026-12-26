import { describe, expect, it } from "vitest";
import factionsJson from "../../src/data/factions.json";
import { FactionDefSchema, type FactionDef } from "../../src/data/schema";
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
  "shaihulud",
  "stillsuit",
  "kwisatz",
  "benegesserit",
  "mentat",
  "padishah",
  "ordos",
  "corrino",
  "sietch",
  "landsraad",
  "choam",
  "windtrap",
  "thumper",
  "crysknife",
  "tleilax",
];
const DENY_PATTERNS = DENYLIST.map((term) => new RegExp(term));
const FRANCHISE_WORD = /\bdune\b/i;
const CARD_BACKGROUNDS = ["#3a2d1f", "#2b2116"];
const MIN_CONTRAST = 3;
const MIN_COLOUR_DISTANCE = 100;
const MAX_POWER_SPREAD = 1.1;
const UNIQUE_IDS: Record<string, string[]> = {
  meridian: [
    "meridian-slab-works",
    "meridian-bastion-battery",
    "meridian-rampart-guard",
    "meridian-bulwark-tank",
  ],
  tessarine: [
    "tessarine-caravan-post",
    "tessarine-windcatcher",
    "tessarine-ridge-skiff",
    "tessarine-gale-marksman",
  ],
};
const COLLATOR = new Intl.Collator("en");
const HEX_COLOUR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

const isLetter = (character: string): boolean => /[a-z]/i.test(character);
const normalise = (text: string): string =>
  Array.from(text).filter(isLetter).join("").toLowerCase();
const findDenied = (text: string): string[] => {
  const flat = normalise(text);
  const hits = DENY_PATTERNS.filter((pattern) => pattern.test(flat)).map(
    (pattern) => pattern.source,
  );
  return FRANCHISE_WORD.test(text) ? [...hits, "dune"] : hits;
};

const rgb = (hex: string): number[] => {
  const match = HEX_COLOUR.exec(hex);
  if (!match) throw new Error(`bad colour ${hex}`);
  return match.slice(1).map((pair) => parseInt(pair, 16));
};
const linear = (value: number): number => {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string): number => {
  const [red = 0, green = 0, blue = 0] = rgb(hex).map(linear);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const distance = (a: string, b: string): number => {
  const other = rgb(b);
  return Math.hypot(...rgb(a).map((value, index) => value - (other[index] ?? 0)));
};
const contrast = (a: string, b: string): number => {
  const light = Math.max(luminance(a), luminance(b));
  const dark = Math.min(luminance(a), luminance(b));
  return (light + 0.05) / (dark + 0.05);
};

const factions: FactionDef[] = factionsJson;
const byId = (id: string): FactionDef => {
  const found = factions.find((f) => f.id === id);
  if (!found) throw new Error(`missing faction ${id}`);
  return found;
};
const allIds = (f: FactionDef): string[] => [...f.structures, ...f.units];
const uniqueIds = (id: string): string[] => UNIQUE_IDS[id] ?? [];
const sorted = (ids: string[]): string[] => [...ids].sort(COLLATOR.compare);
const modifier = (id: string, key: string): number => byId(id).modifiers[key] ?? Number.NaN;

// Hit points x damage per credit (damage scales with 1/cost) x build speed x income.
// unitSpeed is traded against unitHealth on purpose and is not part of the measure.
const balance = (id: string): number =>
  (modifier(id, "unitHealth") / 1000) *
  (1000 / modifier(id, "unitCost")) ** 2 *
  (modifier(id, "buildSpeed") / 1000) *
  (modifier(id, "harvestRate") / 1000);

// For buildSpeed and harvestRate a higher per-mille value means faster or more (1000 = baseline).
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

  it("gives each house at least 3 unique ids", () => {
    expect(uniqueIds("meridian").length).toBeGreaterThanOrEqual(3);
    expect(uniqueIds("tessarine").length).toBeGreaterThanOrEqual(3);
  });

  it("lists exactly the shared roles plus its own unique ids", () => {
    for (const f of factions) {
      const expected = [...SHARED_STRUCTURES, ...SHARED_UNITS, ...uniqueIds(f.id)];
      expect(sorted(allIds(f))).toEqual(sorted(expected));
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

  it("reads buildSpeed and harvestRate so the text matches the numbers", () => {
    expect(modifier("tessarine", "buildSpeed")).toBeGreaterThan(modifier("meridian", "buildSpeed"));
    expect(modifier("meridian", "buildSpeed")).toBeLessThan(1000);
    expect(modifier("tessarine", "buildSpeed")).toBeGreaterThan(1000);
  });

  it("keeps the balance measure within 10% across houses", () => {
    const powers = factions.map((f) => balance(f.id));
    expect(Math.max(...powers) / Math.min(...powers)).toBeLessThanOrEqual(MAX_POWER_SPREAD);
  });

  it("uses #rrggbb colours that differ between houses", () => {
    for (const f of factions) expect(f.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(byId("meridian").color.toLowerCase()).not.toBe(byId("tessarine").color.toLowerCase());
  });

  it("keeps each colour at 3:1 against both card backgrounds and apart from the other", () => {
    for (const f of factions) {
      for (const background of CARD_BACKGROUNDS) {
        expect(contrast(f.color, background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      }
    }
    const apart = distance(byId("meridian").color, byId("tessarine").color);
    expect(apart).toBeGreaterThanOrEqual(MIN_COLOUR_DISTANCE);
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

  it("normalises case, hyphens, spaces and punctuation before matching", () => {
    expect(findDenied("Bene-Gesserit")).toEqual(["benegesserit"]);
    expect(findDenied("Shai Hulud")).toEqual(["shaihulud"]);
    expect(findDenied("ORDOS")).toEqual(["ordos"]);
    expect(findDenied("Sh.ai_Hu lud")).toEqual(["shaihulud"]);
  });

  it("blocks the franchise name as a word but allows ordinary words containing it", () => {
    expect(findDenied("Dune")).toEqual(["dune"]);
    expect(findDenied("the dune-sea")).toEqual(["dune"]);
    expect(findDenied("rolling dunes and redundancy")).toEqual([]);
  });

  it("detects every denylisted term", () => {
    for (const term of DENYLIST) expect(findDenied(term.toUpperCase())).toContain(term);
  });

  it("contains no denylisted terms in any text field or id", () => {
    for (const f of factions) {
      const texts = [f.id, f.name, f.description, f.playStyle, ...allIds(f)];
      for (const text of texts) expect(findDenied(text)).toEqual([]);
    }
  });
});
