import { button, element, mount, type Dispose } from "./dom";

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

export function showDebrief(
  root: HTMLElement,
  beat: StoryBeat,
  outcome: string,
  onContinue: () => void,
): Dispose {
  const screen = beatScreen(beat, outcome);
  screen.append(button("Continue", onContinue));
  return mount(root, screen);
}
