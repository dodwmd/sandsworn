import { element, mount, type Dispose } from "./dom";

export function showError(root: HTMLElement, message: string): Dispose {
  const screen = element("section", "ui-screen ui-error");
  screen.setAttribute("role", "alert");
  screen.append(
    element("h1", "ui-title", "Sandsworn could not start"),
    element("p", "ui-text", message),
  );
  return mount(root, screen);
}
