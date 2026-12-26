import { describe, expect, it } from "vitest";
import { StoryBeatSchema } from "../../src/data/schema";
import type { StoryBeat as ScreenBeat } from "../../src/ui/screens";
import beats from "../../src/data/story/level-01.json";

const FACTIONS = ["meridian", "tessarine"];
const KINDS = ["briefing", "debrief-win", "debrief-lose"];
const DENYLIST = [
  "spice",
  "melange",
  "dune",
  "arrakis",
  "arrakeen",
  "atreides",
  "harkonnen",
  "fremen",
  "ordos",
  "corrino",
  "sardaukar",
  "padishah",
  "bene gesserit",
  "mentat",
  "kwisatz",
  "shai-hulud",
  "sandworm",
  "muad'dib",
  "stillsuit",
  "crysknife",
  "ornithopter",
  "caladan",
  "giedi",
  "kaitain",
  "landsraad",
  "guild navigator",
  "imperium",
];

type Beat = (typeof beats)[number];

const asScreenBeats: ScreenBeat[] = beats;

function beatFor(factionId: string, kind: string): Beat {
  const found = beats.find((beat) => beat.factionId === factionId && beat.kind === kind);
  if (found === undefined) throw new Error(`missing beat ${factionId} ${kind}`);
  return found;
}

function textOf(beat: Beat): string {
  return [beat.title, ...beat.paragraphs].join("\n").toLowerCase();
}

describe("level-01 story beats", () => {
  it("has exactly six beats with unique ids", () => {
    expect(beats).toHaveLength(6);
    expect(new Set(beats.map((beat) => beat.id)).size).toBe(6);
  });

  it("covers every faction and kind exactly once", () => {
    for (const factionId of FACTIONS) {
      for (const kind of KINDS) {
        const matches = beats.filter((b) => b.factionId === factionId && b.kind === kind);
        expect(matches).toHaveLength(1);
      }
    }
  });

  it("targets level-01 only", () => {
    for (const beat of beats) expect(beat.levelId).toBe("level-01");
  });

  it("has a title and two to four non-empty paragraphs per beat", () => {
    for (const beat of beats) {
      expect(beat.title.trim()).not.toBe("");
      expect(beat.paragraphs.length).toBeGreaterThanOrEqual(2);
      expect(beat.paragraphs.length).toBeLessThanOrEqual(4);
      for (const paragraph of beat.paragraphs) expect(paragraph.trim()).not.toBe("");
    }
  });

  it("sets up a next chapter in each win debrief", () => {
    for (const factionId of FACTIONS) {
      expect(textOf(beatFor(factionId, "debrief-win"))).toMatch(/next chapter/);
    }
  });

  it("prompts a retry in each lose debrief", () => {
    for (const factionId of FACTIONS) {
      expect(textOf(beatFor(factionId, "debrief-lose"))).toMatch(/try again/);
    }
  });

  it("contains no franchise terms", () => {
    for (const beat of beats) {
      for (const term of DENYLIST) {
        const pattern = new RegExp(`(^|[^a-z])${term}([^a-z]|$)`);
        expect(textOf(beat), term).not.toMatch(pattern);
      }
    }
  });

  it("names each house in its own briefing and mentions glint", () => {
    expect(textOf(beatFor("meridian", "briefing"))).toContain("meridian");
    expect(textOf(beatFor("tessarine", "briefing"))).toContain("tessarine");
    for (const factionId of FACTIONS) {
      expect(textOf(beatFor(factionId, "briefing"))).toContain("glint");
    }
  });

  it("gives the two houses distinct text", () => {
    for (const kind of KINDS) {
      const a = beatFor("meridian", kind).paragraphs.join();
      const b = beatFor("tessarine", kind).paragraphs.join();
      expect(a).not.toBe(b);
    }
  });

  it("is assignable to the screen beat shape", () => {
    expect(asScreenBeats).toHaveLength(6);
  });

  it("validates against the StoryBeat schema", () => {
    for (const beat of beats) expect(StoryBeatSchema.safeParse(beat).success).toBe(true);
  });
});
