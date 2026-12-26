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
});
