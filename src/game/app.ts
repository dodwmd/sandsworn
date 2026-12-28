import type { Outcome } from "../ui/outcome";
import { markLevelComplete, type CampaignProgress } from "./progress";

export type AppState =
  | { readonly screen: "title" }
  | { readonly screen: "houseSelect" }
  | { readonly screen: "briefing"; readonly levelId: string; readonly houseId: string }
  | { readonly screen: "battle"; readonly levelId: string; readonly houseId: string }
  | {
      readonly screen: "debrief";
      readonly outcome: Outcome;
      readonly levelId: string;
      readonly houseId: string;
    };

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
  dispatch(event: AppEvent): AppState;
}

type Screen<K extends AppState["screen"]> = Extract<AppState, { screen: K }>;

type Effect =
  | { readonly kind: "startBattle"; readonly levelId: string; readonly houseId: string }
  | { readonly kind: "saveProgress"; readonly levelId: string; readonly houseId: string };

interface Step {
  readonly state: AppState;
  readonly effect?: Effect;
}

const go = (state: AppState, effect?: Effect): Step => ({ state: Object.freeze(state), effect });
const toTitle = (): Step => go({ screen: "title" });
const toBriefing = (levelId: string, houseId: string): Step =>
  go({ screen: "briefing", levelId, houseId });
const toBattle = (levelId: string, houseId: string): Step =>
  go({ screen: "battle", levelId, houseId }, { kind: "startBattle", levelId, houseId });
const toDebrief = (outcome: Outcome, levelId: string, houseId: string): Step =>
  go(
    { screen: "debrief", outcome, levelId, houseId },
    outcome === "victory" ? { kind: "saveProgress", levelId, houseId } : undefined,
  );

function onTitle(event: AppEvent, state: Screen<"title">): Step {
  return event.type === "start" ? go({ screen: "houseSelect" }) : go(state);
}

function onHouseSelect(event: AppEvent, state: Screen<"houseSelect">, deps: AppDeps): Step {
  if (event.type !== "selectHouse") return go(state);
  return toBriefing(firstLevel(deps), event.houseId);
}

function firstLevel(deps: AppDeps): string {
  return deps.levelIds[0];
}

function onBriefing(event: AppEvent, state: Screen<"briefing">): Step {
  return event.type === "begin" ? toBattle(state.levelId, state.houseId) : go(state);
}

function onBattle(event: AppEvent, state: Screen<"battle">): Step {
  const { levelId, houseId } = state;
  if (event.type === "defeat") return toDebrief("defeat", levelId, houseId);
  if (event.type === "victory") return toDebrief("victory", levelId, houseId);
  return go(state);
}

function onWonDebrief(event: AppEvent, state: Screen<"debrief">, deps: AppDeps): Step {
  if (event.type !== "continue") return go(state);
  const next = deps.levelIds.at(deps.levelIds.indexOf(state.levelId) + 1);
  return next === undefined ? toTitle() : toBriefing(next, state.houseId);
}

function onLostDebrief(event: AppEvent, state: Screen<"debrief">): Step {
  return event.type === "quit" ? toTitle() : go(state);
}

function onDebrief(event: AppEvent, state: Screen<"debrief">, deps: AppDeps): Step {
  if (event.type === "retry") return toBattle(state.levelId, state.houseId);
  return state.outcome === "victory"
    ? onWonDebrief(event, state, deps)
    : onLostDebrief(event, state);
}

function transition(state: AppState, event: AppEvent, deps: AppDeps): Step {
  switch (state.screen) {
    case "title":
      return onTitle(event, state);
    case "houseSelect":
      return onHouseSelect(event, state, deps);
    case "briefing":
      return onBriefing(event, state);
    case "battle":
      return onBattle(event, state);
    case "debrief":
      return onDebrief(event, state, deps);
  }
}

function runEffect(effect: Effect, deps: AppDeps): void {
  if (effect.kind === "startBattle") {
    deps.startBattle(effect.levelId, effect.houseId);
    return;
  }
  const updated = markLevelComplete(deps.progress.load(), effect.levelId, effect.houseId);
  deps.progress.save(updated);
}

function assertValidLevelIds(levelIds: readonly string[]): void {
  if (levelIds.length === 0) throw new RangeError("levelIds must not be empty");
  if (new Set(levelIds).size !== levelIds.length) {
    throw new RangeError("levelIds must not contain duplicates");
  }
}

function presentThenRun(state: AppState, effect: Effect | undefined, deps: AppDeps): void {
  const failures: unknown[] = [];
  const attempt = (step: () => void): void => {
    try {
      step();
    } catch (error) {
      failures.push(error);
    }
  };
  attempt(() => {
    deps.presenter.show(state);
  });
  if (effect)
    attempt(() => {
      runEffect(effect, deps);
    });
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, "presenter and effect both failed");
}

function createProcessor(deps: AppDeps): App {
  let current: AppState = Object.freeze({ screen: "title" });
  let processing = false;
  const queue: AppEvent[] = [];

  function handle(event: AppEvent): void {
    const { state, effect } = transition(current, event, deps);
    if (state === current) return;
    current = state;
    presentThenRun(current, effect, deps);
  }

  // A failure resets the flag and drops queued events: they were meant for a state the failed step never finished.
  function drain(): void {
    processing = true;
    try {
      for (let next = queue.shift(); next; next = queue.shift()) handle(next);
    } finally {
      processing = false;
      queue.length = 0;
    }
  }

  deps.presenter.show(current);
  return {
    state: () => current,
    dispatch(event) {
      queue.push(event);
      if (!processing) drain();
      return current;
    },
  };
}

export function createApp(deps: AppDeps): App {
  const levelIds = Object.freeze([...deps.levelIds]);
  assertValidLevelIds(levelIds);
  return createProcessor({ ...deps, levelIds });
}
