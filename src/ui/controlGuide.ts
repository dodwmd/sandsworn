import { PAN_KEYS, ROTATE_KEYS } from "../render/cameraKeys";
import {
  ATTACK_MOVE_KEY,
  BUILD_MENU_KEY,
  DISMISS_KEY,
  FAST_SPEED_KEY,
  HELP_KEYS,
  HOLD_KEY,
  IDLE_HARVESTER_KEY,
  LAST_BUILT_KEY,
  PLAIN_MOVE_MODIFIER,
  NORMAL_SPEED_KEY,
  PAUSE_KEY,
  REPAIR_KEY,
  SELL_KEYS,
  PLACE_READY_KEY,
  SLAB_KEY,
  STOP_KEY,
  UNIT_MENU_KEY,
} from "./bindings";

interface GuideRow {
  readonly action: string;
  readonly keys: string;
}

export interface GuideSection {
  readonly title: string;
  readonly rows: readonly GuideRow[];
}

const SPECIAL_LABELS = new Map([
  ["Escape", "Esc"],
  ["Period", "."],
  ["ArrowUp", "Up arrow"],
  ["ArrowDown", "Down arrow"],
  ["ArrowLeft", "Left arrow"],
  ["ArrowRight", "Right arrow"],
]);

export function keyLabel(code: string): string {
  return SPECIAL_LABELS.get(code) ?? code.replace(/^(Key|Digit)/, "");
}

function joinKeys(codes: readonly string[]): string {
  return codes.map(keyLabel).join(", ");
}

function panKeys(axis: "right" | "forward", sign: number): string {
  const codes = [...PAN_KEYS].filter(([, step]) => step[axis] === sign).map(([code]) => code);
  return joinKeys(codes);
}

function rotateKeys(): string {
  const side = (sign: number, name: string): string[] =>
    [...ROTATE_KEYS]
      .filter(([, step]) => step === sign)
      .map(([code]) => `${keyLabel(code)} (${name})`);
  return [...side(-1, "left"), ...side(1, "right")].join(", ");
}

export const CONTROL_GUIDE: readonly GuideSection[] = [
  {
    title: "Units",
    rows: [
      { action: "Select", keys: "Left click a unit" },
      { action: "Box select", keys: "Drag with the left button" },
      { action: "Add to selection", keys: "Shift and click or drag" },
      { action: "Toggle in selection", keys: "Ctrl and click" },
      {
        action: "Move or attack",
        keys: "Right click ground or an enemy (harvesters stop there and stay idle)",
      },
      {
        action: "Harvest glint",
        keys: "Right click glint ground with harvesters selected: they mine, unload and return to the field until you give another order (harvesters are idle until ordered)",
      },
      {
        action: "Unload harvesters",
        keys: "Right click your refinery with harvesters selected (they unload at once, then stand idle)",
      },
      {
        action: "Lifter pick up",
        keys: "Right click one of your ground vehicles with a single lifter selected",
      },
      {
        action: "Lifter set down",
        keys: "Right click free ground with a single lifter that is carrying (the selection panel shows its cargo)",
      },
      {
        action: "Lifter plain move",
        keys: `Hold ${PLAIN_MOVE_MODIFIER} and right click with a single lifter selected: it flies there without picking up or setting down`,
      },
      { action: "Stop", keys: keyLabel(STOP_KEY) },
      { action: "Hold position", keys: keyLabel(HOLD_KEY) },
      {
        action: "Attack-move",
        keys: `${keyLabel(ATTACK_MOVE_KEY)}, then left click the destination (right click or ${keyLabel(DISMISS_KEY)} cancels)`,
      },
      {
        action: "Queue orders",
        keys: "Hold Shift while you right click, or while you click the attack-move destination: the order waits behind the current one",
      },
      { action: "Select the next idle harvester", keys: keyLabel(IDLE_HARVESTER_KEY) },
      { action: "Select every unit of a type in view", keys: "Double click a unit" },
      { action: "Add every unit of a type in view", keys: "Shift and double click a unit" },
      { action: "Select the newest unit", keys: keyLabel(LAST_BUILT_KEY) },
      { action: "Assign a control group", keys: "Ctrl and 1 to 9" },
      { action: "Recall a control group", keys: "Shift and 1 to 9" },
      { action: "Centre on a control group", keys: "Shift and 1 to 9, twice quickly" },
    ],
  },
  {
    title: "Structures",
    rows: [
      { action: "Select a structure", keys: "Left click one of your structures" },
      {
        action: "Set a rally point",
        keys: "Right click ground with a unit-producing structure selected (units it builds then walk there)",
      },
      {
        action: "Clear the rally point",
        keys: "The Clear rally button in the selection panel",
      },
      {
        action: "Sell the selected structure",
        keys: `${joinKeys(SELL_KEYS)}, or the Sell button in the selection panel (it shows the refund, and selling is immediate)`,
      },
      {
        action: "Repair the selected structure (toggle)",
        keys: `${keyLabel(REPAIR_KEY)}, or the Repair button in the selection panel (restores health for glint; pauses while you cannot pay and stops at full health)`,
      },
    ],
  },
  {
    title: "Training units",
    rows: [
      {
        action: "Train a unit",
        keys: "Select your Barracks, Vehicle Factory or another producer, then click the unit in its panel (shift and click fills its queue)",
      },
      {
        action: "Focus the selected producer's unit list",
        keys: `${keyLabel(UNIT_MENU_KEY)} (again for next unit), then Enter or Space to queue one, Shift and Enter to fill the queue`,
      },
      { action: "Cancel a queued unit", keys: "The x button on its row in the producer's panel" },
    ],
  },
  {
    title: "Building",
    rows: [
      {
        action: "Build a structure",
        keys: "Click it in the Structures list, click again when ready",
      },
      { action: "Focus build list", keys: `${keyLabel(BUILD_MENU_KEY)} (again for next item)` },
      { action: "Pick focused item", keys: "Enter or Space" },
      { action: "Place ready structure", keys: keyLabel(PLACE_READY_KEY) },
      { action: "Place concrete", keys: keyLabel(SLAB_KEY) },
      { action: "Place the structure", keys: "Left click a green ghost on the slab" },
      { action: "Cancel placing", keys: `Right click or ${keyLabel(DISMISS_KEY)}` },
    ],
  },
  {
    title: "Camera",
    rows: [
      { action: "Pan forward", keys: panKeys("forward", 1) },
      { action: "Pan back", keys: panKeys("forward", -1) },
      { action: "Pan left", keys: panKeys("right", -1) },
      { action: "Pan right", keys: panKeys("right", 1) },
      { action: "Pan with the mouse", keys: "Screen edge, or middle button drag" },
      { action: "Zoom", keys: "Mouse wheel" },
      { action: "Rotate", keys: rotateKeys() },
      { action: "Minimap", keys: "Left click to centre the view" },
    ],
  },
  {
    title: "Game speed",
    rows: [
      { action: "Pause or resume", keys: keyLabel(PAUSE_KEY) },
      { action: "Normal or double speed", keys: joinKeys([NORMAL_SPEED_KEY, FAST_SPEED_KEY]) },
    ],
  },
  {
    title: "Help",
    rows: [
      { action: "Show or hide this help", keys: joinKeys(HELP_KEYS) },
      { action: "Close this help", keys: keyLabel(DISMISS_KEY) },
    ],
  },
];
