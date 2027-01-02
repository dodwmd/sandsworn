import { z } from "zod";

const MAX_OBJECTIVE_TEXT = 60;
const COUNT_PLACEHOLDER = "{count}";

const objectiveText = z.string().trim().min(1).max(MAX_OBJECTIVE_TEXT);

export const ObjectiveSchema = z.strictObject({
  win: objectiveText,
  warnLast: objectiveText,
  countSeen: objectiveText.includes(COUNT_PLACEHOLDER),
  noneSpotted: objectiveText,
  noneStanding: objectiveText,
});

export type ObjectiveText = z.infer<typeof ObjectiveSchema>;
