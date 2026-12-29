import { describe, expect, it, vi, type Mock } from "vitest";
import {
  createPlacementPresenter,
  type PlacementPresenter,
} from "../../src/game/placementPresenter";
import { PlacementMode } from "../../src/ui/placement";

function rig(text: () => string | undefined): {
  presenter: PlacementPresenter;
  label: { show: Mock; hide: Mock };
} {
  const mode = new PlacementMode(0);
  const ghost = { show: vi.fn(), hide: vi.fn() };
  const label = { show: vi.fn(), hide: vi.fn() };
  const presenter = createPlacementPresenter({ mode, ghost, label, describe: text });
  return { presenter, label };
}

describe("placement presenter label", () => {
  it("moves the label with the cursor while the text stays the same", () => {
    const { presenter, label } = rig(() => "Needs concrete");
    presenter.present({ sx: 10, sy: 10 });
    presenter.present({ sx: 10, sy: 10 });
    presenter.present({ sx: 30, sy: 10 });
    presenter.present({ sx: 30, sy: 25 });
    expect(label.show.mock.calls).toEqual([
      ["Needs concrete", { sx: 10, sy: 10 }],
      ["Needs concrete", { sx: 30, sy: 10 }],
      ["Needs concrete", { sx: 30, sy: 25 }],
    ]);
  });

  it("hides the label once when there is nothing to say or no cursor", () => {
    let text: string | undefined = "x";
    const { presenter, label } = rig(() => text);
    presenter.present({ sx: 1, sy: 1 });
    text = undefined;
    presenter.present({ sx: 1, sy: 1 });
    presenter.present({ sx: 1, sy: 1 });
    expect(label.hide).toHaveBeenCalledOnce();
    text = "x";
    presenter.present(undefined);
    expect(label.hide).toHaveBeenCalledOnce();
    expect(label.show).toHaveBeenCalledOnce();
  });
});
