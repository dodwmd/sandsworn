import { FAST_SPEED_KEY, NORMAL_SPEED_KEY, PAUSE_KEY } from "./bindings";
import { button, element, type Dispose } from "./dom";
import { bindUnshiftedHotkeys } from "./hotkeys";

export interface SpeedPorts {
  pause(): void;
  resume(): void;
  setSpeed(multiplier: number): void;
}

type Mode = "pause" | "normal" | "fast";
type Running = Exclude<Mode, "pause">;

const NORMAL_SPEED = 1;
export const FAST_SPEED = 2;

const LABELS: Readonly<Record<Mode, string>> = { pause: "Pause", normal: "1x", fast: "2x" };
const MULTIPLIERS: Readonly<Record<Running, number>> = {
  normal: NORMAL_SPEED,
  fast: FAST_SPEED,
};
const MODES: readonly Mode[] = ["pause", "normal", "fast"];

interface Control {
  readonly mode: () => Mode;
  readonly select: (mode: Mode) => void;
  readonly togglePause: () => void;
}

function createControl(ports: SpeedPorts, onChange: (mode: Mode) => void): Control {
  let mode: Mode = "normal";
  let running: Running = "normal";
  const select = (next: Mode): void => {
    if (next === mode) return;
    if (next === "pause") ports.pause();
    else {
      if (mode === "pause") ports.resume();
      ports.setSpeed(MULTIPLIERS[next]);
      running = next;
    }
    mode = next;
    onChange(mode);
  };
  return {
    mode: () => mode,
    select,
    togglePause: () => {
      select(mode === "pause" ? running : "pause");
    },
  };
}

function buildButtons(
  control: Control,
  signal: AbortSignal,
): { readonly node: HTMLElement; readonly refresh: () => void } {
  const node = element("div", "ui-speed");
  const buttons = MODES.map((mode) => {
    const entry = button(
      LABELS[mode],
      () => {
        control.select(mode);
      },
      signal,
    );
    entry.classList.add("ui-speed-button");
    return { mode, entry };
  });
  node.append(...buttons.map(({ entry }) => entry));
  const refresh = (): void => {
    for (const { mode, entry } of buttons) {
      entry.setAttribute("aria-pressed", String(mode === control.mode()));
    }
  };
  refresh();
  return { node, refresh };
}

export function mountSpeedControl(root: HTMLElement, ports: SpeedPorts): Dispose {
  const lifetime = new AbortController();
  let refresh = (): void => undefined;
  const control = createControl(ports, () => {
    refresh();
  });
  const view = buildButtons(control, lifetime.signal);
  refresh = view.refresh;
  root.append(view.node);
  const stopKeys = bindUnshiftedHotkeys(
    window,
    new Map([
      [PAUSE_KEY, control.togglePause],
      [
        NORMAL_SPEED_KEY,
        () => {
          control.select("normal");
        },
      ],
      [
        FAST_SPEED_KEY,
        () => {
          control.select("fast");
        },
      ],
    ]),
  );
  return () => {
    stopKeys();
    lifetime.abort();
    view.node.remove();
  };
}
