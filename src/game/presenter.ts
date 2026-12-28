import type { GameData } from "../data/loader";
import type { StoryBeat as StoryBeatDef } from "../data/schema";
import type { Dispose } from "../ui/dom";
import { showFactionSelect } from "../ui/faction-select";
import { showBriefing, showDebrief, showTitle } from "../ui/screens";
import type { AppEvent, AppState } from "./app";

export interface Presenter {
  show(state: AppState): void;
  dispose: Dispose;
}

type Dispatch = (event: AppEvent) => void;
type Beat = StoryBeatDef["kind"];

function findBeat(data: GameData, kind: Beat, levelId: string, houseId: string): StoryBeatDef {
  const beat = [...data.story.values()].find(
    (b) => b.kind === kind && b.levelId === levelId && b.factionId === houseId,
  );
  if (!beat) throw new Error(`no ${kind} story for ${houseId} on ${levelId}`);
  return beat;
}

function debriefKind(outcome: "victory" | "defeat"): Beat {
  return outcome === "victory" ? "debrief-win" : "debrief-lose";
}

function present(root: HTMLElement, data: GameData, dispatch: Dispatch, state: AppState): Dispose {
  switch (state.screen) {
    case "title":
      return showTitle(root, () => {
        dispatch({ type: "start" });
      });
    case "houseSelect":
      return showFactionSelect(root, [...data.factions.values()], (houseId) => {
        dispatch({ type: "selectHouse", houseId });
      });
    case "briefing":
      return showBriefing(root, findBeat(data, "briefing", state.levelId, state.houseId), () => {
        dispatch({ type: "begin" });
      });
    case "battle":
      return () => undefined;
    case "debrief": {
      const beat = findBeat(data, debriefKind(state.outcome), state.levelId, state.houseId);
      return showDebrief(root, beat, state.outcome, {
        onContinue: () => {
          dispatch({ type: "continue" });
        },
        onQuit: () => {
          dispatch({ type: "quit" });
        },
        onRetry: () => {
          dispatch({ type: "retry" });
        },
      });
    }
  }
}

export function createPresenter(root: HTMLElement, data: GameData, dispatch: Dispatch): Presenter {
  let dismiss: Dispose = () => undefined;
  const dispose = (): void => {
    dismiss();
    dismiss = () => undefined;
  };
  return {
    show(state) {
      dispose();
      dismiss = present(root, data, dispatch, state);
    },
    dispose,
  };
}
