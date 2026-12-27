if (typeof HTMLCanvasElement !== "undefined") {
  const fakeContext = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: () => undefined,
  };
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return fakeContext;
  } as unknown as HTMLCanvasElement["getContext"];
}
