import type { FactionDef } from "../data/schema";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";
import { HUD_COVER_SELECTORS } from "./hudCover";
import type { GlintLedger } from "./glintLedger";
import { mountHoverTip, type HoverTip } from "./hoverTip";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import type { StructureDefLookup } from "./structureDefLookup";
import { tipFor, type HoverTarget, type TipSources } from "./tipContent";
import type { UnitDefLookup } from "./unitDefLookup";

export interface TipHooks {
  readonly structureDefOf: StructureDefLookup;
  readonly factionOf: (owner: number) => FactionDef | undefined;
}

export interface TipMountDeps extends TipHooks {
  readonly root: HTMLElement;
  readonly canvas: HTMLElement;
  readonly level: LevelTerrain;
  readonly glint: GlintLedger;
  readonly unitDefOf: UnitDefLookup;
  readonly placement: PlacementMode;
  latest(): SnapshotMessage | undefined;
  targetAt(pixel: PixelPoint): HoverTarget | null;
  overlayOpen(): boolean;
}

function sourcesCache(deps: TipMountDeps): () => TipSources | undefined {
  let cached: TipSources | undefined;
  return () => {
    const snapshot = deps.latest();
    if (!snapshot) return undefined;
    if (cached?.snapshot !== snapshot) {
      const { level, glint, unitDefOf, structureDefOf, factionOf } = deps;
      cached = { snapshot, level, glint, unitDefOf, structureDefOf, factionOf };
    }
    return cached;
  };
}

function coveredBy(root: HTMLElement, client: { x: number; y: number }): boolean {
  return HUD_COVER_SELECTORS.some((selector) =>
    [...root.querySelectorAll(selector)].some((node) => {
      const box = node.getBoundingClientRect();
      return (
        client.x >= box.left &&
        client.x <= box.right &&
        client.y >= box.top &&
        client.y <= box.bottom
      );
    }),
  );
}

export function mountTip(deps: TipMountDeps): HoverTip {
  return mountHoverTip({
    host: deps.root,
    canvas: deps.canvas,
    sources: sourcesCache(deps),
    describe: tipFor,
    targetAt: (pixel) => deps.targetAt(pixel),
    suppressed: () => deps.placement.state.kind !== "idle" || deps.overlayOpen(),
    coveredAt: (client) => coveredBy(deps.root, client),
  });
}
