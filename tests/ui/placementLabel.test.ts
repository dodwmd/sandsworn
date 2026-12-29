// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createPlacementLabel } from "../../src/ui/placementLabel";

function mounted(): { label: ReturnType<typeof createPlacementLabel>; node: HTMLElement } {
  const host = document.createElement("div");
  const canvas = document.createElement("canvas");
  host.append(canvas);
  document.body.append(host);
  const label = createPlacementLabel(host, canvas);
  const node = host.querySelector<HTMLElement>(".ui-placement-label");
  if (!node) throw new Error("label not mounted");
  return { label, node };
}

describe("placement label", () => {
  it("starts hidden and shows its text above the cursor", () => {
    const { label, node } = mounted();
    expect(node.hidden).toBe(true);
    label.show("Needs concrete", { sx: 100, sy: 200 });
    expect(node.hidden).toBe(false);
    expect(node.textContent).toBe("Needs concrete");
    expect(node.style.transform).toBe("translateY(-100%)");
    expect(node.style.left).toBe("100px");
  });

  it("drops below the cursor when there is no room above", () => {
    const { label, node } = mounted();
    label.show("Needs concrete", { sx: 100, sy: 5 });
    expect(node.style.transform).toBe("none");
  });

  it("hides and disposes", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 1, sy: 100 });
    label.hide();
    expect(node.hidden).toBe(true);
    label.dispose();
    expect(node.isConnected).toBe(false);
  });
});
