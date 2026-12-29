import type { Dispose } from "./dom";

export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function isPlainPress(event: KeyboardEvent): boolean {
  return !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

function typedKey(event: KeyboardEvent): string {
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
}

function listenToKeys(target: Window, onKey: (event: KeyboardEvent) => void): Dispose {
  const lifetime = new AbortController();
  target.addEventListener(
    "keydown",
    (event) => {
      if (isPlainPress(event) && !isTyping(event.target)) onKey(event);
    },
    { signal: lifetime.signal },
  );
  return () => {
    lifetime.abort();
  };
}

export function bindHotkeys(target: Window, bindings: ReadonlyMap<string, () => void>): Dispose {
  return listenToKeys(target, (event) => {
    bindings.get(event.code)?.();
  });
}

export function bindUnshiftedHotkeys(
  target: Window,
  bindings: ReadonlyMap<string, () => void>,
): Dispose {
  return listenToKeys(target, (event) => {
    if (!event.shiftKey) bindings.get(event.code)?.();
  });
}

export function bindTypedKeys(target: Window, bindings: ReadonlyMap<string, () => void>): Dispose {
  return listenToKeys(target, (event) => {
    const handler = bindings.get(typedKey(event));
    if (!handler) return;
    event.preventDefault();
    handler();
  });
}
