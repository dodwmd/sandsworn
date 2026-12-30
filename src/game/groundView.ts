import type { Dispose } from "../ui/dom";
import { createGlintLedger, mountGlintView, type GlintLedger } from "./glintLedger";
import type { LevelTerrain } from "./levelTerrain";
import { mountSlabView } from "./slabLedger";
import type { SnapshotSource } from "./snapshotFeed";
import type { GameScene } from "../render/scene";

export interface GroundView {
  readonly glint: GlintLedger;
  dispose: Dispose;
}

export function mountGroundView(
  game: Pick<GameScene, "setGround">,
  level: LevelTerrain,
  source: SnapshotSource,
  glintFull: Int32Array,
): GroundView {
  const glint = createGlintLedger(level, glintFull);
  const redraw = (): void => {
    game.setGround(level.terrain, level.slab, glint);
  };
  const stopSlabs = mountSlabView(source, level, { setSlabs: redraw });
  const stopGlint = mountGlintView(source, { ledger: glint, level }, redraw);
  return {
    glint,
    dispose() {
      stopGlint();
      stopSlabs();
    },
  };
}
