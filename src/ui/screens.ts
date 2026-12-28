import { button, element, mount, type Dispose } from "./dom";
import { OUTCOME_LABELS, type Outcome } from "./outcome";

export interface StoryBeat {
  title: string;
  paragraphs: string[];
  speaker?: string;
}

function beatScreen(beat: StoryBeat, outcome: string | undefined): HTMLElement {
  const screen = element("section", "ui-screen ui-beat");
  if (outcome !== undefined) screen.append(element("p", "ui-outcome", outcome));
  screen.append(element("h1", "ui-title", beat.title));
  if (beat.speaker !== undefined) screen.append(element("p", "ui-speaker", beat.speaker));
  for (const paragraph of beat.paragraphs) screen.append(element("p", "ui-text", paragraph));
  return screen;
}

export function showTitle(root: HTMLElement, onStart: () => void): Dispose {
  const screen = element("section", "ui-screen ui-title-screen");
  screen.append(element("h1", "ui-title", "Sandsworn"), button("Start", onStart));
  return mount(root, screen);
}

export function showBriefing(root: HTMLElement, beat: StoryBeat, onContinue: () => void): Dispose {
  const screen = beatScreen(beat, undefined);
  screen.append(button("Continue", onContinue));
  return mount(root, screen);
}

export interface DebriefActions {
  onContinue: () => void;
  onRetry: () => void;
  onQuit: () => void;
}

const RETRY_LABELS: Record<Outcome, string> = { victory: "Play again", defeat: "Retry" };

export function showDebrief(
  root: HTMLElement,
  beat: StoryBeat,
  outcome: Outcome,
  actions: DebriefActions,
): Dispose {
  const listeners = new AbortController();
  const screen = beatScreen(beat, OUTCOME_LABELS[outcome]);
  const choices =
    outcome === "victory" ? [button("Continue", actions.onContinue, listeners.signal)] : [];
  choices.push(button(RETRY_LABELS[outcome], actions.onRetry, listeners.signal));
  if (outcome === "defeat") choices.push(button("Quit to title", actions.onQuit, listeners.signal));
  screen.append(...choices);
  const dismiss = mount(root, screen);
  choices[0].focus();
  return () => {
    listeners.abort();
    dismiss();
  };
}
