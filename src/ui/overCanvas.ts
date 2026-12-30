export function isOverCanvas(canvas: HTMLElement, clientX: number, clientY: number): boolean {
  return canvas.ownerDocument.elementFromPoint(clientX, clientY) === canvas;
}
