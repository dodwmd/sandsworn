import { markLevelComplete, type CampaignProgress } from "./progress";

export type AppState =
  | { screen: "title" }
  | { screen: "houseSelect" }
  | { screen: "briefing"; levelId: string; houseId: string }
  | { screen: "battle"; levelId: string; houseId: string }
  | { screen: "debrief"; outcome: "won" | "lost"; levelId: string; houseId: string };

export type AppEvent =
  | { type: "start" }
  | { type: "selectHouse"; houseId: string }
  | { type: "begin" }
  | { type: "victory" }
  | { type: "defeat" }
  | { type: "continue" }
  | { type: "retry" }
  | { type: "quit" };

export interface AppDeps {
  levelIds: readonly string[];
  presenter: { show(state: AppState): void };
  progress: { load(): CampaignProgress; save(progress: CampaignProgress): void };
  startBattle(levelId: string, houseId: string): void;
}

export interface App {
  state(): AppState;
  dispatch(event: AppEvent): void;
}

type Screen<K extends AppState["screen"]> = Extract<AppState, { screen: K }>;

const stay = (state: AppState): AppState => state;
const toTitle = (): AppState => ({ screen: "title" });
const toHouseSelect = (): AppState => ({ screen: "houseSelect" });
const toBriefing = (levelId: string, houseId: string): AppState => ({
  screen: "briefing",
  levelId,
  houseId,
});
const toBattle = (levelId: string, houseId: string): AppState => ({
  screen: "battle",
  levelId,
  houseId,
});
const toDebrief = (outcome: "won" | "lost", levelId: string, houseId: string): AppState => ({
  screen: "debrief",
  outcome,
  levelId,
  houseId,
});

function onTitle(event: AppEvent, state: Screen<"title">): AppState {
  return event.type === "start" ? toHouseSelect() : stay(state);
}

function onHouseSelect(event: AppEvent, state: Screen<"houseSelect">, deps: AppDeps): AppState {
  const first = deps.levelIds.at(0);
  if (event.type !== "selectHouse" || first === undefined) return stay(state);
  return toBriefing(first, event.houseId);
}

function onBriefing(event: AppEvent, state: Screen<"briefing">, deps: AppDeps): AppState {
  if (event.type !== "begin") return stay(state);
  deps.startBattle(state.levelId, state.houseId);
  return toBattle(state.levelId, state.houseId);
}

function onBattle(event: AppEvent, state: Screen<"battle">, deps: AppDeps): AppState {
  const { levelId, houseId } = state;
  if (event.type === "defeat") return toDebrief("lost", levelId, houseId);
  if (event.type !== "victory") return stay(state);
  const updated = markLevelComplete(deps.progress.load(), levelId, houseId);
  deps.progress.save(updated);
  return toDebrief("won", levelId, houseId);
}

function onWonDebrief(event: AppEvent, state: Screen<"debrief">, deps: AppDeps): AppState {
  if (event.type !== "continue") return stay(state);
  const next = deps.levelIds.at(deps.levelIds.indexOf(state.levelId) + 1);
  if (next === undefined) return toTitle();
  return toBriefing(next, state.houseId);
}

function onLostDebrief(event: AppEvent, state: Screen<"debrief">, deps: AppDeps): AppState {
  if (event.type === "quit") return toTitle();
  if (event.type !== "retry") return stay(state);
  deps.startBattle(state.levelId, state.houseId);
  return toBattle(state.levelId, state.houseId);
}

function onDebrief(event: AppEvent, state: Screen<"debrief">, deps: AppDeps): AppState {
  return state.outcome === "won"
    ? onWonDebrief(event, state, deps)
    : onLostDebrief(event, state, deps);
}

function transition(state: AppState, event: AppEvent, deps: AppDeps): AppState {
  switch (state.screen) {
    case "title":
      return onTitle(event, state);
    case "houseSelect":
      return onHouseSelect(event, state, deps);
    case "briefing":
      return onBriefing(event, state, deps);
    case "battle":
      return onBattle(event, state, deps);
    case "debrief":
      return onDebrief(event, state, deps);
  }
}

export function createApp(deps: AppDeps): App {
  let current: AppState = { screen: "title" };
  deps.presenter.show(current);
  return {
    state: () => current,
    dispatch(event) {
      const next = transition(current, event, deps);
      if (next === current) return;
      current = next;
      deps.presenter.show(current);
    },
  };
}
