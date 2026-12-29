import type { Dispose } from "./dom";

const SLACK_PX = 1;

export interface ScrollCue {
  refresh(): void;
  dispose: Dispose;
}

export function attachScrollCue(node: HTMLElement): ScrollCue {
  const refresh = (): void => {
    const hiddenBelow = node.scrollHeight - node.clientHeight - node.scrollTop;
    node.toggleAttribute("data-more-above", node.scrollTop > SLACK_PX);
    node.toggleAttribute("data-more-below", hiddenBelow > SLACK_PX);
  };
  const lifetime = new AbortController();
  node.addEventListener("scroll", refresh, { signal: lifetime.signal });
  const resizes = new ResizeObserver(refresh);
  resizes.observe(node);
  const rowChanges = new MutationObserver(refresh);
  rowChanges.observe(node, { childList: true });
  return {
    refresh,
    dispose() {
      lifetime.abort();
      resizes.disconnect();
      rowChanges.disconnect();
    },
  };
}
