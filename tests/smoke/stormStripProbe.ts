const LANE_TEXTS = {
  ".ui-toast:not(.ui-toast-storm)": "Construction Yard ready: click to place",
  ".ui-alert-banner": "Base under attack",
  ".ui-toast-storm": "Glass storm in 10:00 from the SW",
};

export const STORM_STRIP_PROBE = `(() => {
  const texts = ${JSON.stringify(LANE_TEXTS)};
  const lane = Object.keys(texts).map((selector) => [selector, document.querySelector("#ui " + selector)]);
  const objective = document.querySelector("#ui .ui-objective-box");
  const fixed = [".ui-side", ".ui-minimap", ".ui-speed", ".ui-help-toggle"].map((selector) => [selector, document.querySelector("#ui " + selector)]);
  const missing = [...lane, ["objective box", objective], ...fixed].filter(([, node]) => !node).map(([name]) => name);
  if (missing.length > 0) return ["missing from the page: " + missing.join(", ")];
  const saved = lane.map(([, node]) => [node.hidden, node.textContent]);
  lane.forEach(([selector, node]) => {
    node.hidden = false;
    node.textContent = texts[selector];
  });
  const named = [...lane, ["objective box", objective], ...fixed];
  const boxes = named.map(([name, node]) => [name, node.getBoundingClientRect()]);
  const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  const problems = [];
  const format = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(",");
  boxes.slice(0, 4).forEach(([name, box]) => {
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
      problems.push(name + " is outside the viewport (" + format(box) + ")");
    }
  });
  const pill = boxes[2][1];
  if (pill.height > parseFloat(getComputedStyle(lane[2][1]).fontSize) * 2) problems.push("the storm strip wraps onto a second line");
  boxes.forEach(([nameA, a], i) => {
    boxes.slice(i + 1).forEach(([nameB, b]) => {
      if (i < 4 && !apart(a, b)) problems.push(nameA + " overlaps " + nameB + " (" + format(a) + " vs " + format(b) + ")");
    });
  });
  lane.forEach(([, node], index) => {
    node.hidden = saved[index][0];
    node.textContent = saved[index][1];
  });
  return problems;
})()`;
