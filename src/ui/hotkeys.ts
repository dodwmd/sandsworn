import type { Dispose } from "./dom";

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function isPlainPress(event: KeyboardEvent): boolean {
  return !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function bindHotkeys(target: Window, bindings: ReadonlyMap<string, () => void>): Dispose {
  const lifetime = new AbortController();
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isPlainPress(event) || isTyping(event.target)) return;
    bindings.get(event.code)?.();
  };
  target.addEventListener("keydown", onKeyDown, { signal: lifetime.signal });
  return () => {
    lifetime.abort();
  };
}
