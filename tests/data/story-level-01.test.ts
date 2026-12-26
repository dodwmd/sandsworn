import { describe, expect, expectTypeOf, it } from "vitest";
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
  "sietch",
  "thumper",
  "carryall",
  "kanly",
  "gom jabbar",
  "lisan al-gaib",
  "kralizec",
  "fedaykin",
  "naib",
  "bashar",
  "ghola",
  "face dancer",
  "choam",
  "ixian",
  "tleilaxu",
  "shaddam",
  "leto",
  "stilgar",
  "chani",
  "wormsign",
  "water of life",
  "mind-killer",
  "deviator",
  "devastator",
  "sonic tank",
  "windtrap",
];
const MAX_PARAGRAPH_LENGTH = 400;

type Beat = (typeof beats)[number];

const APOSTROPHES = /[\u2018\u2019]/g;
const COMBINING_MARKS = /\p{M}/gu;
const NON_LETTER_RUNS = /[^a-z]+/g;

function normalise(parts: readonly string[]): string {
  return parts
    .join(" ")
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(APOSTROPHES, "'")
    .replace(NON_LETTER_RUNS, " ")
    .trim();
}

function findFranchiseTerms(parts: readonly string[]): string[] {
  const haystack = normalise(parts);
  return DENYLIST.filter((term) => new RegExp(`\\b${normalise([term])}`).test(haystack));
}

function checkedText(beat: Beat): string[] {
  return [beat.title, beat.speaker, ...beat.paragraphs];
}

function beatFor(factionId: string, kind: string): Beat {
  const found = beats.find((beat) => beat.factionId === factionId && beat.kind === kind);
  if (found === undefined) throw new Error(`missing beat ${factionId} ${kind}`);
  return found;
}

function textOf(beat: Beat): string {
  return [beat.title, ...beat.paragraphs].join("\n").toLowerCase();
}

function beatsOf(factionId: string): Beat[] {
  return beats.filter((beat) => beat.factionId === factionId);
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

  it("contains no franchise terms in title, speaker or paragraphs", () => {
    for (const beat of beats) expect(findFranchiseTerms(checkedText(beat)), beat.id).toEqual([]);
  });

  it("does not flag generic vocabulary", () => {
    expect(findFranchiseTerms(["Harvesters feed the refinery and the silos."])).toEqual([]);
  });

  it("catches terms in the speaker field", () => {
    expect(
      findFranchiseTerms(checkedText({ ...beatFor("meridian", "briefing"), speaker: "Stilgar" })),
    ).toContain("stilgar");
  });

  it("catches plurals and suffixes", () => {
    for (const text of ["spices", "the dunes", "sandworms", "mentats", "stillsuits"]) {
      expect(findFranchiseTerms([text]), text).not.toEqual([]);
    }
  });

  it("catches curly apostrophes", () => {
    expect(findFranchiseTerms(["Muad\u2019dib"])).toContain("muad'dib");
  });

  it("catches accented spellings", () => {
    expect(findFranchiseTerms(["Atr\u00e9ides"])).toContain("atreides");
    expect(findFranchiseTerms(["Harkonnen\u0301"])).toContain("harkonnen");
  });

  it("catches spacing and hyphen variants", () => {
    expect(findFranchiseTerms(["shai hulud"])).toContain("shai-hulud");
    expect(findFranchiseTerms(["Shai   Hulud"])).toContain("shai-hulud");
    expect(findFranchiseTerms(["Gom-Jabbar"])).toContain("gom jabbar");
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
    expectTypeOf(beats).toExtend<ScreenBeat[]>();
  });

  it("derives each id from level, faction and kind", () => {
    for (const beat of beats) {
      expect(beat.id).toBe(`${beat.levelId}-${beat.factionId}-${beat.kind}`);
    }
  });

  it("uses one speaker per house and different speakers across houses", () => {
    const speakers = FACTIONS.map((factionId) => new Set(beatsOf(factionId).map((b) => b.speaker)));
    for (const speaker of speakers) expect(speaker.size).toBe(1);
    expect(speakers[0]).not.toEqual(speakers[1]);
  });

  it("keeps paragraphs within the layout budget", () => {
    for (const beat of beats) {
      for (const paragraph of beat.paragraphs) {
        expect(paragraph.length).toBeLessThanOrEqual(MAX_PARAGRAPH_LENGTH);
      }
    }
  });

  it("validates against the StoryBeat schema", () => {
    for (const beat of beats) expect(StoryBeatSchema.safeParse(beat).success).toBe(true);
  });
});
