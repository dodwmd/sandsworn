import { describe, expectTypeOf, it } from "vitest";
import { listen } from "../../src/render/cameraTrackers";

describe("listen typing", () => {
  it("ties the handler parameter to the event name", () => {
    const canvas = {} as HTMLCanvasElement;
    const onWheel = (_event: WheelEvent): void => undefined;
    const onKey = (_event: KeyboardEvent): void => undefined;
    expectTypeOf(listen<HTMLCanvasElement, "wheel">).toBeCallableWith(canvas, "wheel", onWheel);
    expectTypeOf(listen<HTMLCanvasElement, "wheel">)
      .parameter(2)
      .not.toEqualTypeOf(onKey);
    expectTypeOf(listen<Window, "keydown">)
      .parameter(2)
      .toEqualTypeOf<(event: KeyboardEvent) => void>();
    expectTypeOf(listen<Window, "keydown">)
      .parameter(2)
      .not.toEqualTypeOf(onWheel);
  });
});
