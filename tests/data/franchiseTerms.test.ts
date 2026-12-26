import { describe, expect, it } from "vitest";
import { DENYLIST, findFranchiseTerms } from "./franchiseTerms";

describe("findFranchiseTerms", () => {
  it("normalises case, hyphens and punctuation before matching", () => {
    expect(findFranchiseTerms(["Bene-Gesserit"])).toEqual(["bene gesserit"]);
    expect(findFranchiseTerms(["Shai-Hulud"])).toEqual(["shai-hulud"]);
    expect(findFranchiseTerms(["ORDOS"])).toEqual(["ordos"]);
  });

  it("blocks the franchise name as a word but allows ordinary words containing it", () => {
    expect(findFranchiseTerms(["Dune"])).toEqual(["dune"]);
    expect(findFranchiseTerms(["the dune-sea"])).toEqual(["dune"]);
    expect(findFranchiseTerms(["redundancy"])).toEqual([]);
  });

  it("matches echoed building names anywhere in a name", () => {
    expect(findFranchiseTerms(["heavy-gun-turret", "Heavy Gun Turret"])).toEqual(["gun turret"]);
    expect(findFranchiseTerms(["x", "Grand Construction Yard"])).toEqual(["construction yard"]);
  });

  it("detects every denylisted term", () => {
    for (const term of DENYLIST) expect(findFranchiseTerms([term.toUpperCase()])).toContain(term);
  });

  it("catches joined compounds and split single-word compounds", () => {
    const cases: [string, string][] = [
      ["ShaiHulud", "shai-hulud"],
      ["BeneGesserit", "bene gesserit"],
      ["MuadDib", "muad'dib"],
      ["GunTurret", "gun turret"],
      ["ConstructionYard", "construction yard"],
      ["Sand Worm", "sand worm"],
      ["Wind Trap", "wind trap"],
      ["Heavy-Gun_Turret", "gun turret"],
    ];
    for (const [text, term] of cases) expect(findFranchiseTerms([text]), text).toContain(term);
  });

  it("does not flag ordinary words or current content names", () => {
    const names = [
      "Skeleton",
      "Mechanic",
      "Sandwyrm",
      "Bastion Battery",
      "Founding Yard",
      "Slab Works",
    ];
    for (const name of names) expect(findFranchiseTerms([name]), name).toEqual([]);
  });

  it("detects every term in spaced, joined and underscore forms", () => {
    for (const term of DENYLIST) {
      const words = term.split(/[^a-z]+/);
      for (const separator of [" ", "", "_"]) {
        const form = words.join(separator);
        expect(findFranchiseTerms([form]), form).toContain(term);
      }
    }
  });

  it("keeps the names that must stay denylisted", () => {
    for (const name of ["Leto", "Chani", "Stilgar", "Harkonnen", "Heavy Factory"]) {
      expect(findFranchiseTerms([name]), name).not.toEqual([]);
    }
  });
});
