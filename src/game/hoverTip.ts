import type { PixelPoint } from "../ui/canvasPointer";
import type { Dispose } from "../ui/dom";
import { mountMouseTip, type MouseTip } from "../ui/mouseTip";
import type { HudRects } from "./hudRects";
import type { HoverTarget, TipLines, TipSources } from "./tipContent";

export interface HoverTipDeps {
  readonly host: HTMLElement;
  readonly canvas: HTMLElement;
  sources(): TipSources | undefined;
  describe(target: HoverTarget, sources: TipSources): TipLines | undefined;
  targetAt(pixel: PixelPoint): HoverTarget | null;
  suppressed(): boolean;
  readonly hud: HudRects;
}

export interface HoverTip {
  step(): void;
  dispose: Dispose;
}

const NO_TICK = -1;

class HoverTipController implements HoverTip {
  private readonly tip: MouseTip;
  private readonly lifetime = new AbortController();
  private readonly pointer = { x: 0, y: 0 };
  private inside = false;
  private pressed = false;
  private moved = false;
  private resolvedTick = NO_TICK;

  constructor(private readonly deps: HoverTipDeps) {
    this.tip = mountMouseTip(deps.host);
    this.listen();
  }

  step(): void {
    if (!this.inside || this.pressed || this.deps.suppressed()) {
      this.withdraw();
      return;
    }
    const tick = this.deps.sources()?.snapshot.tick;
    if (this.moved || tick !== this.resolvedTick) this.resolve(tick);
  }

  dispose(): void {
    this.lifetime.abort();
    this.tip.dispose();
  }

  private withdraw(): void {
    this.tip.hide();
    this.resolvedTick = NO_TICK;
  }

  private resolve(tick: number | undefined): void {
    this.resolvedTick = tick ?? NO_TICK;
    const sources = this.deps.sources();
    const box = this.deps.canvas.getBoundingClientRect();
    const pixel = { sx: this.pointer.x - box.left, sy: this.pointer.y - box.top };
    const target = sources && this.deps.targetAt(pixel);
    const lines = target && this.deps.describe(target, sources);
    if (lines) this.display(lines, box);
    else this.tip.hide();
    this.moved = false;
  }

  private display(lines: TipLines, box: DOMRect): void {
    this.tip.show(lines);
    const area = {
      left: box.left,
      top: box.top,
      right: box.left + box.width,
      bottom: box.top + box.height,
    };
    this.tip.moveTo(this.pointer, area, this.deps.hud.boxes());
  }

  private listen(): void {
    const options = { signal: this.lifetime.signal };
    this.deps.canvas.addEventListener(
      "mousemove",
      (event) => {
        this.pointerMoved(event);
      },
      options,
    );
    this.deps.canvas.addEventListener(
      "mouseleave",
      () => {
        this.inside = false;
      },
      options,
    );
    this.deps.canvas.addEventListener(
      "mousedown",
      () => {
        this.pressed = true;
      },
      options,
    );
    window.addEventListener(
      "mouseup",
      () => {
        this.pressed = false;
      },
      options,
    );
  }

  private pointerMoved(event: MouseEvent): void {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.inside = !this.deps.hud.contains(this.pointer);
    this.moved = true;
    if (event.buttons !== 0) this.pressed = true;
  }
}

export function mountHoverTip(deps: HoverTipDeps): HoverTip {
  return new HoverTipController(deps);
}
