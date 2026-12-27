import { vi } from "vitest";

export interface CanvasContextStub {
  readonly painted: Uint8ClampedArray[];
}

export function stubCanvasContext(): CanvasContextStub {
  const painted: Uint8ClampedArray[] = [];
  const context = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: (image: { data: Uint8ClampedArray }) => {
      painted.push(Uint8ClampedArray.from(image.data));
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((id: string) =>
    id === "2d" ? context : null) as unknown as HTMLCanvasElement["getContext"]);
  return { painted };
}
