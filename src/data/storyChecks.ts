import type { GameData, Report } from "./gameData";
import type { StoryBeat } from "./schema";

const STORY_KINDS = ["briefing", "debrief-win", "debrief-lose"] as const;

export function checkStoryDuplicates(story: StoryBeat[], report: Report): void {
  const firstAt = new Map<string, number>();
  story.forEach((beat, i) => {
    const key = `${beat.levelId}/${beat.factionId}/${beat.kind}`;
    const first = firstAt.get(key);
    if (first === undefined) firstAt.set(key, i);
    else {
      report(
        `story[${String(i)}]: duplicate ${beat.kind} for level '${beat.levelId}' faction '${beat.factionId}' (first at story[${String(first)}])`,
      );
    }
  });
}

function hasBeat(beats: StoryBeat[], levelId: string, factionId: string, kind: string): boolean {
  return beats.some((b) => b.levelId === levelId && b.factionId === factionId && b.kind === kind);
}

export function checkStoryCoverage(data: GameData, report: Report): void {
  const beats = [...data.story.values()];
  const pairs = [...data.levels.keys()].flatMap((levelId) =>
    [...data.factions.keys()].map((factionId) => ({ levelId, factionId })),
  );
  for (const { levelId, factionId } of pairs) {
    for (const kind of STORY_KINDS) {
      if (!hasBeat(beats, levelId, factionId, kind)) {
        report(`story: level '${levelId}' faction '${factionId}' is missing a ${kind}`);
      }
    }
  }
}
