import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";

const MIN_OWN_PIXELS = 300;
const MIN_MINIMAP_OWN = 8;
const MIN_MINIMAP_OUTLINE = 20;
const MIN_MINIMAP_TERRAIN = 20;
const CENTROID_MIN = 0.2;
const CENTROID_MAX = 0.85;

interface Scan {
  readonly missing?: boolean;
  readonly ownPixels: number;
  readonly enemyPixels: number;
  readonly centroidX: number;
  readonly centroidY: number;
  readonly minimapOwn: number;
  readonly minimapOutline: number;
  readonly minimapTerrain: number;
  readonly minimapSignature: number;
}

const SCAN_SCRIPT = `(async (data) => {
  const img = new Image();
  img.src = "data:image/png;base64," + data;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const scale = img.width / innerWidth;
  const side = document.querySelector(".ui-side")?.getBoundingClientRect();
  const mini = document.querySelector("#ui .ui-minimap")?.getBoundingClientRect();
  if (!side || !mini) return { missing: true };
  const own = (r, g, b) => b > 120 && b > r + 70;
  const enemy = (r, g, b) => r > 150 && g < 90 && b < 90;
  const outline = (r, g, b) => r > 235 && g > 235 && b > 235;
  const terrain = (r, g, b) => Math.abs(r - 214) < 40 && Math.abs(g - 183) < 40 && Math.abs(b - 118) < 40;
  const scan = (left, top, right, bottom, tests) => {
    const w = Math.max(1, Math.floor((right - left) * scale));
    const h = Math.max(1, Math.floor((bottom - top) * scale));
    const px = ctx.getImageData(Math.floor(left * scale), Math.floor(top * scale), w, h).data;
    const counts = tests.map(() => 0);
    let sumX = 0;
    let sumY = 0;
    let sig = 0;
    for (let i = 0; i < px.length; i += 4) {
      tests.forEach((test, k) => {
        if (!test(px[i], px[i + 1], px[i + 2])) return;
        counts[k]++;
        if (k === 0) {
          sumX += (i / 4) % w;
          sumY += Math.floor(i / 4 / w);
          sig = (sig * 31 + i) % 1000000007;
        }
      });
    }
    return { counts, sig, cx: counts[0] ? sumX / counts[0] / w : 0, cy: counts[0] ? sumY / counts[0] / h : 0 };
  };
  const main = scan(0, 0, side.left, mini.top, [own, enemy]);
  const map = scan(mini.left, mini.top, mini.right, mini.bottom, [own, outline, terrain]);
  return {
    ownPixels: main.counts[0],
    enemyPixels: main.counts[1],
    centroidX: main.cx,
    centroidY: main.cy,
    minimapOwn: map.counts[0],
    minimapOutline: map.counts[1],
    minimapTerrain: map.counts[2],
    minimapSignature: map.sig,
  };
})`;

async function scanScreen(page: Cdp): Promise<Scan> {
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return (await evaluate(
    page,
    `${SCAN_SCRIPT}(${JSON.stringify(String(shot.data))})`,
    true,
  )) as Scan;
}

function framingProblems(scan: Scan): string[] {
  const problems: string[] = [];
  if (scan.ownPixels < MIN_OWN_PIXELS) {
    problems.push(
      `the player's base is not drawn in the player colour (${String(scan.ownPixels)} px)`,
    );
  }
  if (scan.enemyPixels > 0) {
    problems.push(`${String(scan.enemyPixels)} enemy-coloured px are on screen at the start`);
  }
  const centred = (v: number, min: number, max: number): boolean => v >= min && v <= max;
  if (
    !centred(scan.centroidX, CENTROID_MIN, CENTROID_MAX) ||
    !centred(scan.centroidY, CENTROID_MIN, 1 - CENTROID_MIN)
  ) {
    problems.push(
      `the player's base is not framed in the clear view area (${scan.centroidX.toFixed(2)}, ${scan.centroidY.toFixed(2)})`,
    );
  }
  return problems;
}

function minimapProblems(scan: Scan): string[] {
  const problems: string[] = [];
  if (scan.minimapOwn < MIN_MINIMAP_OWN)
    problems.push("the minimap shows no player-coloured markers");
  if (scan.minimapOutline < MIN_MINIMAP_OUTLINE)
    problems.push("the minimap shows no camera outline");
  if (scan.minimapTerrain < MIN_MINIMAP_TERRAIN)
    problems.push("the minimap shows no explored terrain tint");
  return problems;
}

export async function minimapSignature(page: Cdp): Promise<number> {
  return (await scanScreen(page)).minimapSignature;
}

export function markersMoveProblems(before: number, after: number): string[] {
  if (before !== after) return [];
  return ["the minimap's own markers did not move while the harvesters drove to glint"];
}

export function markersStillProblems(before: number, after: number): string[] {
  if (before === after) return [];
  return ["the minimap's own markers moved although no unit was given an order"];
}

export async function readabilityProblems(page: Cdp): Promise<string[]> {
  const scan = await scanScreen(page);
  if (scan.missing) return ["the battle view has no side column or minimap to scan"];
  return [...framingProblems(scan), ...minimapProblems(scan)];
}
