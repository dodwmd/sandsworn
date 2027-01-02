const LONGEST_STORM_TEXT = "Glass storm in 10:00 from the SW";
const LONGEST_READY_TEXT = "Construction Yard ready: click to place";

export const STORM_STRIP_PROBE = `(() => {
  const strip = document.querySelector("#ui .ui-toast-storm");
  const ready = document.querySelector("#ui .ui-toast:not(.ui-toast-storm)");
  const side = document.querySelector("#ui .ui-side");
  const objective = document.querySelector("#ui .ui-objective-box");
  if (!strip || !ready || !side || !objective) return ["no storm strip, ready toast, side column or objective box"];
  const saved = [strip, ready].map((node) => [node.hidden, node.textContent]);
  strip.hidden = false;
  strip.textContent = ${JSON.stringify(LONGEST_STORM_TEXT)};
  ready.hidden = false;
  ready.textContent = ${JSON.stringify(LONGEST_READY_TEXT)};
  const box = strip.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(strip).lineHeight) || box.height;
  const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  const checks = [
    [box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight, "is outside the viewport"],
    [!apart(box, side.getBoundingClientRect()), "runs over the side column"],
    [!apart(box, objective.getBoundingClientRect()), "covers the objective box"],
    [!apart(box, ready.getBoundingClientRect()), "covers the ready toast"],
    [box.height > lineHeight * 1.5 + 16, "wraps onto a second line"],
  ];
  [strip, ready].forEach((node, index) => {
    node.hidden = saved[index][0];
    node.textContent = saved[index][1];
  });
  const rects = [box, objective.getBoundingClientRect()].map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(","));
  return checks.filter(([bad]) => bad).map(([, why]) => "the storm strip " + why + " (strip " + rects[0] + ", objective " + rects[1] + ")");
})()`;
