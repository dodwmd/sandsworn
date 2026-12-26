import { button, element, mount, type Dispose } from "./screens";

export interface FactionCard {
  id: string;
  name: string;
  description: string;
  playStyle: string;
  color: string;
}

function card(faction: FactionCard, onPick: (id: string) => void): HTMLElement {
  const node = element("article", "ui-card");
  node.style.borderColor = faction.color;
  node.append(
    element("h2", "ui-card-name", faction.name),
    element("p", "ui-text", faction.description),
    element("p", "ui-playstyle", faction.playStyle),
    button(`Play ${faction.name}`, () => {
      onPick(faction.id);
    }),
  );
  return node;
}

export function showFactionSelect(
  root: HTMLElement,
  factions: readonly FactionCard[],
  onPick: (id: string) => void,
): Dispose {
  const screen = element("section", "ui-screen ui-factions");
  screen.append(element("h1", "ui-title", "Choose a faction"));
  if (factions.length === 0) screen.append(element("p", "ui-empty", "No factions available."));
  for (const faction of factions) screen.append(card(faction, onPick));
  return mount(root, screen);
}
