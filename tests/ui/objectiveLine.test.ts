// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mountObjectiveLine } from "../../src/ui/objectiveLine";

afterEach(() => {
  document.body.replaceChildren();
});

describe("objective line", () => {
  it("shows the objective and hides the warning when empty", () => {
    const line = mountObjectiveLine(document.body);
    line.update({ objective: "Destroy all", warning: "" });
    const objective = document.querySelector<HTMLElement>(".ui-objective");
    const warning = document.querySelector<HTMLElement>(".ui-objective-warning");
    expect(objective?.textContent).toBe("Destroy all");
    expect(warning?.hidden).toBe(true);
  });

  it("shows the warning as a status when given", () => {
    const line = mountObjectiveLine(document.body);
    line.update({ objective: "Destroy all", warning: "Keep one" });
    const warning = document.querySelector<HTMLElement>(".ui-objective-warning");
    expect(warning?.hidden).toBe(false);
    expect(warning?.textContent).toBe("Keep one");
    expect(warning?.getAttribute("role")).toBe("status");
  });

  it("removes itself on dispose", () => {
    mountObjectiveLine(document.body).dispose();
    expect(document.querySelector(".ui-objective")).toBeNull();
  });
});
