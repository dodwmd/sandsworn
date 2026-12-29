import { z } from "zod";
import { parseOrThrow } from "./parseOrThrow";

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb");

/*
 * One tint per seat, whatever house the seat plays, so a player always tells their own
 * units and structures from the enemy's.
 */
const SeatColorsSchema = z
  .strictObject({ player: HexColor, enemy: HexColor })
  .refine((seats) => seats.player.toLowerCase() !== seats.enemy.toLowerCase(), {
    message: "the player and enemy seats need different colors",
  });

export type SeatColors = z.infer<typeof SeatColorsSchema>;

const BYTE_MAX = 255;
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
