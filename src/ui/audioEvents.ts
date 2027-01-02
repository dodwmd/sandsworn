import type { SnapshotMessage } from "../game/protocol";
import type { CueId } from "./audio";

export type AudioEvent = SnapshotMessage["events"][number];

export interface AudioEventState {
  readonly lastPlayed: Readonly<Partial<Record<CueId, number>>>;
}

export interface AudioEventResult {
  readonly cues: CueId[];
  readonly state: AudioEventState;
}

export const EMPTY_AUDIO_EVENT_STATE: AudioEventState = { lastPlayed: {} };

export const CUE_MIN_SPACING_TICKS: Readonly<Record<CueId, number>> = {
  click: 3,
  "build-complete": 20,
  "structure-ready": 20,
  "unit-ready": 20,
  attack: 5,
  explosion: 10,
  "wyrm-warning": 60,
  "storm-warning": 60,
};

const CUE_FOR_EVENT: Readonly<Record<string, CueId>> = {
  wyrmWarning: "wyrm-warning",
  wyrmSign: "wyrm-warning",
  assetAttacked: "attack",
  structureDestroyed: "explosion",
  buildComplete: "build-complete",
  structureReady: "structure-ready",
};

function cueForEvent(event: AudioEvent): CueId | undefined {
  return Object.hasOwn(CUE_FOR_EVENT, event.type) ? CUE_FOR_EVENT[event.type] : undefined;
}

function isDue(cue: CueId, state: AudioEventState, tick: number): boolean {
  const last = state.lastPlayed[cue];
  return last === undefined || tick < last || tick - last >= CUE_MIN_SPACING_TICKS[cue];
}

export function cuesForEvents(
  events: readonly AudioEvent[],
  state: AudioEventState,
  tick: number,
): AudioEventResult {
  if (!Number.isFinite(tick)) return { cues: [], state };
  const cues: CueId[] = [];
  const lastPlayed = { ...state.lastPlayed };
  for (const event of events) {
    const cue = cueForEvent(event);
    if (cue === undefined || !isDue(cue, { lastPlayed }, tick)) continue;
    cues.push(cue);
    lastPlayed[cue] = tick;
  }
  return { cues, state: { lastPlayed } };
}
