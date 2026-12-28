// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { rawGameContent } from "../../src/data/content";
import type { AppEvent, AppState } from "../../src/game/app";
import { createPresenter, type Presenter } from "../../src/game/presenter";

const data = loadGameData(rawGameContent);
const LEVEL = "level-01";
const HOUSE = "meridian";
let root: HTMLElement;
let dispatch: ReturnType<typeof vi.fn<(event: AppEvent) => void>>;
let presenter: Presenter;

function click(label: string): void {
  const match = [...root.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!match) throw new Error(`no button ${label}`);
  match.click();
}

function beatTitle(kind: string): string {
  const beat = [...data.story.values()].find(
    (b) => b.kind === kind && b.levelId === LEVEL && b.factionId === HOUSE,
  );
  if (!beat) throw new Error(`no ${kind} beat`);
  return beat.title;
}

beforeEach(() => {
  document.body.replaceChildren();
  root = document.createElement("div");
  document.body.append(root);
  dispatch = vi.fn<(event: AppEvent) => void>();
  presenter = createPresenter(root, data, dispatch);
});

const battle: AppState = { screen: "battle", levelId: LEVEL, houseId: HOUSE };

describe("createPresenter", () => {
  it("shows the title and starts on click", () => {
    presenter.show({ screen: "title" });
    expect(root.textContent).toContain("Sandsworn");
    click("Start");
    expect(dispatch).toHaveBeenCalledWith({ type: "start" });
  });

  it("lists every faction and selects the chosen house", () => {
    presenter.show({ screen: "houseSelect" });
    expect(root.querySelectorAll(".ui-card")).toHaveLength(data.factions.size);
    const second = [...data.factions.values()][1];
    click(`Play ${second.name}`);
    expect(dispatch).toHaveBeenCalledWith({ type: "selectHouse", houseId: second.id });
  });

  it("shows the briefing beat for the level and house and begins on continue", () => {
    presenter.show({ screen: "briefing", levelId: LEVEL, houseId: HOUSE });
    expect(root.textContent).toContain("Charter Line, Cinder Basin");
    click("Continue");
    expect(dispatch).toHaveBeenCalledWith({ type: "begin" });
  });

  it("clears the screen for a battle", () => {
    presenter.show({ screen: "title" });
    presenter.show(battle);
    expect(root.children).toHaveLength(0);
  });

  it("shows the win beat after victory and continues", () => {
    presenter.show({ screen: "debrief", outcome: "victory", levelId: LEVEL, houseId: HOUSE });
    expect(root.textContent).toContain("Victory");
    expect(root.textContent).toContain(beatTitle("debrief-win"));
    expect(root.textContent).not.toContain(beatTitle("debrief-lose"));
    click("Continue");
    expect(dispatch).toHaveBeenCalledWith({ type: "continue" });
    click("Play again");
    expect(dispatch).toHaveBeenLastCalledWith({ type: "retry" });
  });

  it("offers retry after defeat and quits to the title", () => {
    presenter.show({ screen: "debrief", outcome: "defeat", levelId: LEVEL, houseId: HOUSE });
    click("Retry");
    expect(dispatch).toHaveBeenLastCalledWith({ type: "retry" });
    click("Quit to title");
    expect(dispatch).toHaveBeenLastCalledWith({ type: "quit" });
  });

  it("detaches the previous screen's handlers when the next one shows", () => {
    presenter.show({ screen: "debrief", outcome: "defeat", levelId: LEVEL, houseId: HOUSE });
    const retry = [...root.querySelectorAll("button")].find((b) => b.textContent === "Retry");
    presenter.show({ screen: "title" });
    retry?.click();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("throws when the story beat is missing", () => {
    expect(() => {
      presenter.show({ screen: "briefing", levelId: LEVEL, houseId: "nobody" });
    }).toThrow(/briefing/);
  });

  it("removes the screen on dispose", () => {
    presenter.show({ screen: "title" });
    presenter.dispose();
    expect(root.children).toHaveLength(0);
  });
});
