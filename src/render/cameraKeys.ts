import type { PanInput } from "./cameraMath";

export const PAN_KEYS = new Map<string, PanInput>([
  ["KeyW", { right: 0, forward: 1 }],
  ["ArrowUp", { right: 0, forward: 1 }],
  ["KeyS", { right: 0, forward: -1 }],
  ["ArrowDown", { right: 0, forward: -1 }],
  ["KeyD", { right: 1, forward: 0 }],
  ["ArrowRight", { right: 1, forward: 0 }],
  ["KeyA", { right: -1, forward: 0 }],
  ["ArrowLeft", { right: -1, forward: 0 }],
]);

export const ROTATE_KEYS = new Map([
  ["KeyQ", -1],
  ["KeyE", 1],
]);
