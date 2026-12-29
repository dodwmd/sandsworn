import { z } from "zod";
import { parseOrThrow } from "./parseOrThrow";

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb");

function colorDistance(a: string, b: string): number {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb) * BYTE_MAX;
}

/*
 * One tint per seat, whatever house the seat plays, so a player always tells their own
 * units and structures from the enemy's.
 */
const SeatColorsSchema = z
  .strictObject({ player: HexColor, enemy: HexColor })
  .refine((seats) => colorDistance(seats.player, seats.enemy) >= MIN_SEAT_DISTANCE, {
    error: "the player and enemy seats need clearly different colors",
  });

export type SeatColors = z.infer<typeof SeatColorsSchema>;

const BYTE_MAX = 255;
const MIN_SEAT_DISTANCE = 100;
const RED_END = 3;
const GREEN_END = 5;
const BLUE_END = 7;

export function loadSeatColors(raw: unknown): SeatColors {
  return parseOrThrow(SeatColorsSchema, raw, "seat colors");
}

export function hexToRgb(hex: string): readonly [number, number, number] {
  const channel = (from: number, to: number): number =>
    parseInt(hex.slice(from, to), 16) / BYTE_MAX;
  return [channel(1, RED_END), channel(RED_END, GREEN_END), channel(GREEN_END, BLUE_END)];
}
