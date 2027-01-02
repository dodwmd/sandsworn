import { rejectText } from "./rejectNotice";

const DETAIL_TEXT: Readonly<Record<string, string>> = {
  outOfBounds: "Off the edge of the map",
  noSlab: "Needs concrete",
  blockedByUnit: "Blocked by a unit",
  blockedByStructure: "Blocked by a structure",
  sealsRefinery: rejectText("blocksRefineryDock"),
  notEnoughSupplies: rejectText("notEnoughSupplies"),
  notRock: rejectText("notRock"),
  alreadySlab: rejectText("alreadySlab"),
  notAdjacent: rejectText("notAdjacent"),
  notSeen: rejectText("notSeen"),
};

export function placementReasonText(reason: string): string {
  return Object.hasOwn(DETAIL_TEXT, reason) ? DETAIL_TEXT[reason] : "Cannot build here";
}
