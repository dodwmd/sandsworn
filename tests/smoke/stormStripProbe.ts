const LONGEST_STORM_TEXT = "Glass storm in 10:00 from the SW";
const LONGEST_READY_TEXT = "Construction Yard ready: click to place";

export const STORM_STRIP_PROBE = `(() => {
  const strip = document.querySelector("#ui .ui-toast-storm");
  const ready = document.querySelector("#ui .ui-toast:not(.ui-toast-storm)");
  const side = document.querySelector("#ui .ui-side");
  if (!strip || !ready || !side) return ["no storm strip or ready toast"];
  const saved = [strip, ready].map((node) => [node.hidden, node.textContent]);
  strip.hidden = false;
  strip.textContent = ${JSON.stringify(LONGEST_STORM_TEXT)};
  ready.hidden = false;
  ready.textContent = ${JSON.stringify(LONGEST_READY_TEXT)};
  const box = strip.getBoundingClientRect();
  const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  const problems = [];
  if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
    problems.push("the storm strip is outside the viewport");
  }
  if (!apart(box, side.getBoundingClientRect())) problems.push("the storm strip runs over the side column");
  if (!apart(box, ready.getBoundingClientRect())) problems.push("the storm strip covers the ready toast");
  [strip, ready].forEach((node, index) => {
    node.hidden = saved[index][0];
    node.textContent = saved[index][1];
  });
  return problems;
})()`;
