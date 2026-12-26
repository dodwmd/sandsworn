const canvas = document.getElementById("game") as HTMLCanvasElement | null;
const ui = document.getElementById("ui");
if (!canvas || !ui) throw new Error("Missing #game or #ui element");
ui.textContent = "Sandsworn: loading...";
