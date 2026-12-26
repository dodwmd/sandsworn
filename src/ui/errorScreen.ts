import { element, mount, type Dispose } from "./dom";

export function showError(root: HTMLElement, heading: string, message: string): Dispose {
  const screen = element("section", "ui-screen ui-error");
  screen.setAttribute("role", "alert");
  screen.append(element("h1", "ui-title", heading), element("p", "ui-text", message));
  return mount(root, screen);
}
