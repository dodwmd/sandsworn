export const DENYLIST = [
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
  "sand worm",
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
  "wind trap",
  "windcatcher",
  "gun turret",
  "construction yard",
  "heavy factory",
];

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

function termPattern(term: string): RegExp {
  return new RegExp(`\\b${normalise([term]).replaceAll(" ", " ?")}`);
}

export function findFranchiseTerms(parts: readonly string[]): string[] {
  const haystack = normalise(parts);
  return DENYLIST.filter((term) => termPattern(term).test(haystack));
}
