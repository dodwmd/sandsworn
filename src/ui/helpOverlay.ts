import { DISMISS_KEY, HELP_KEYS } from "./bindings";
import type { GuideSection } from "./controlGuide";
import { button, element, type Dispose } from "./dom";
import { bindTypedKeys } from "./hotkeys";
import { attachScrollCue, type ScrollCue } from "./scrollCue";

const TITLE = "How to play";
const DIALOG_ID = "ui-help-dialog";
const TITLE_ID = "ui-help-title";

interface OverlayNodes {
  readonly dialog: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly close: HTMLButtonElement;
  readonly cue: ScrollCue;
}

function sectionNode(section: GuideSection): HTMLElement {
  const node = element("section", "ui-help-section");
  const list = element("dl", "ui-help-rows");
  node.append(element("h3", "ui-help-heading", section.title), list);
  for (const row of section.rows) {
    list.append(
      element("dt", "ui-help-action", row.action),
      element("dd", "ui-help-keys", row.keys),
    );
  }
  return node;
}

function buildBody(guide: readonly GuideSection[]): HTMLElement {
  const body = element("div", "ui-help-body");
  body.append(...guide.map(sectionNode));
  return body;
}

function buildDialog(body: HTMLElement, close: HTMLElement): HTMLElement {
  const dialog = element("div", "ui-help");
  dialog.id = DIALOG_ID;
  dialog.hidden = true;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-labelledby", TITLE_ID);
  const heading = element("h2", "ui-help-title", TITLE);
  heading.id = TITLE_ID;
  dialog.append(heading, body, close);
  return dialog;
}

function buildToggle(onClick: () => void, signal: AbortSignal): HTMLButtonElement {
  const toggle = button("?", onClick, signal);
  toggle.classList.add("ui-help-toggle");
  toggle.setAttribute("aria-label", TITLE);
  toggle.setAttribute("aria-controls", DIALOG_ID);
  toggle.setAttribute("aria-expanded", "false");
  return toggle;
}

function buildNodes(
  guide: readonly GuideSection[],
  actions: { toggle: () => void; close: () => void },
  signal: AbortSignal,
): OverlayNodes {
  const close = button("Close", actions.close, signal);
  close.classList.add("ui-help-close");
  const body = buildBody(guide);
  return {
    dialog: buildDialog(body, close),
    toggle: buildToggle(actions.toggle, signal),
    close,
    cue: attachScrollCue(body),
  };
}

function setOpen(nodes: OverlayNodes, open: boolean): void {
  nodes.dialog.hidden = !open;
  nodes.toggle.setAttribute("aria-expanded", String(open));
  (open ? nodes.close : nodes.toggle).focus({ preventScroll: true });
}

function isOpen(nodes: OverlayNodes): boolean {
  return !nodes.dialog.hidden;
}

function keyBindings(nodes: OverlayNodes, flip: () => void): Map<string, () => void> {
  const bindings = new Map<string, () => void>(HELP_KEYS.map((code) => [code, flip]));
  bindings.set(DISMISS_KEY, () => {
    if (isOpen(nodes)) setOpen(nodes, false);
  });
  return bindings;
}

export function mountHelpOverlay(root: HTMLElement, guide: readonly GuideSection[]): Dispose {
  const lifetime = new AbortController();
  const flip = (): void => {
    setOpen(nodes, !isOpen(nodes));
  };
  const close = (): void => {
    setOpen(nodes, false);
  };
  const nodes: OverlayNodes = buildNodes(guide, { toggle: flip, close }, lifetime.signal);
  root.append(nodes.toggle, nodes.dialog);
  const stopKeys = bindTypedKeys(window, keyBindings(nodes, flip));
  return () => {
    stopKeys();
    nodes.cue.dispose();
    lifetime.abort();
    nodes.toggle.remove();
    nodes.dialog.remove();
  };
}
