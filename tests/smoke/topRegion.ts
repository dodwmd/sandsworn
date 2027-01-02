const MIN_LIST_ROWS = 2;
const SHORT_SCREEN_PX = 520;
const MIN_LIST_ROWS_SHORT = 1;

export const TOP_REGION_PROBE = `(() => {
  const top = document.querySelector("#ui .ui-side-top");
  const slot = document.querySelector("#ui .ui-side-slot");
  const hud = document.querySelector("#ui .ui-hud");
  const list = document.querySelector("#ui .ui-structures");
  if (!top || !slot || !hud || !list) return ["no side column regions"];
  const problems = [];
  const overflow = top.scrollHeight - top.clientHeight;
  if (overflow > 1) problems.push("the top region overflows by " + overflow + " px");
  if (top.getBoundingClientRect().bottom > slot.getBoundingClientRect().top + 1) {
    problems.push("the top region runs under the panel slot");
  }
  const hudBox = hud.getBoundingClientRect();
  if (hudBox.top < 0 || hudBox.bottom > top.getBoundingClientRect().bottom + 1) {
    problems.push("the Battle status is not fully inside the top region");
  }
  const listBox = list.getBoundingClientRect();
  list.scrollTop = 0;
  const rows = [...list.querySelectorAll(".ui-production-item")].filter((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= listBox.top && box.bottom <= listBox.bottom && hit !== null && node.contains(hit);
  }).length;
  const wanted = innerHeight < ${String(SHORT_SCREEN_PX)} ? ${String(MIN_LIST_ROWS_SHORT)} : ${String(MIN_LIST_ROWS)};
  if (rows < wanted) {
    problems.push("only " + rows + " Structures list rows can be clicked without scrolling");
  }
  return problems;
})()`;
