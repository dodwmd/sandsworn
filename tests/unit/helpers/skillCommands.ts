const COMMAND_WORDS = new Set(
  (
    "make git gh pnpm npx node bash sh sudo rm cp mv sed awk curl wget chmod chown env kill pkill " +
    "pgrep xargs find echo cat tee dd ln unset export"
  ).split(" "),
);

const SAFE_TARGETS = new Set(
  (
    "test test-fast test-slow test-changed lint-changed typecheck lint format-check deps dead dup " +
    "quality ci overlap help golden-update"
  ).split(" "),
);

const ARG = /^(?:<[\w-]+>|[\w./%,=-])+$/;
const QUOTED = /^(?:"[^"]*"|'[^']*')$/;
const MAKE_ARGS = /^ARGS="(?!-)[\w./<>*-]+(?: (?!-)[\w./<>*-]+)*"$/;
const DASHES = /^[-‐-―−]/;

interface Rule {
  words: string[];
  flags: string[];
}

const RULES: Rule[] = [
  { words: ["git", "fetch"], flags: [] },
  { words: ["git", "merge"], flags: [] },
  { words: ["git", "worktree", "list"], flags: [] },
  { words: ["git", "merge-base"], flags: ["--is-ancestor"] },
  {
    words: ["git", "rev-list"],
    flags: ["--count", "--first-parent", "--no-merges", "--merges"],
  },
  { words: ["git", "show"], flags: ["--remerge-diff", "--format"] },
  { words: ["git", "log"], flags: ["--format"] },
  { words: ["gh", "pr", "list"], flags: ["--state", "--limit", "--json"] },
  { words: ["gh", "pr", "view"], flags: ["--json", "--jq"] },
  { words: ["gh", "pr", "checks"], flags: [] },
];

function tokens(command: string): string[] {
  return command.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
}

function argProblem(rule: Rule, token: string): string | undefined {
  if (DASHES.test(token)) {
    return rule.flags.includes(token.split("=")[0]) ? undefined : `flag ${token}`;
  }
  return ARG.test(token) || QUOTED.test(token) ? undefined : `argument ${token}`;
}

function makeProblem(words: string[], skill: string): string | undefined {
  const [, target = "", ...rest] = words;
  if (!SAFE_TARGETS.has(target)) return `make target ${target}`;
  if (target === "golden-update" && skill !== "golden-update")
    return `make ${target} outside its skill`;
  return rest.every((word) => MAKE_ARGS.test(word)) && rest.length <= 1 ? undefined : "make args";
}

export function commandProblem(command: string, skill: string): string | undefined {
  const words = tokens(command);
  if (words[0] === "make") return makeProblem(words, skill);
  const rule = RULES.find((candidate) => candidate.words.every((word, at) => words[at] === word));
  if (!rule) return "command not allowed";
  return words
    .slice(rule.words.length)
    .map((word) => argProblem(rule, word))
    .find((problem) => problem !== undefined);
}

function isCommandSpan(span: string): boolean {
  const first = span.trim().split(/\s+/)[0];
  return COMMAND_WORDS.has(first) || /^\w+=/.test(first) || first.startsWith("$");
}

function fencedBlocks(text: string): string[] {
  return text
    .split("```")
    .filter((_, at) => at % 2 === 1)
    .map((block) => block.slice(block.indexOf("\n") + 1));
}

function proseOutsideFences(text: string): string {
  return text
    .split("```")
    .filter((_, at) => at % 2 === 0)
    .join("\n");
}

function inlineSpans(text: string): string[] {
  return [...proseOutsideFences(text).matchAll(/`([^`\n]+)`/g)].map((span) => span[1]);
}

export function commandsIn(text: string): string[] {
  const fenced = fencedBlocks(text).flatMap((block) =>
    block.split("\n").filter((line) => line.trim() !== ""),
  );
  return [...fenced, ...inlineSpans(text).filter(isCommandSpan)];
}

const PROSE_COMMANDS = [
  /\b(?:git|gh|make|rm|sed|cp|mv|curl|wget|sudo|chmod|chown)\s+\S/,
  /\b(?:kill|pkill|pgrep|xargs|unset|env|echo)\s+\S/,
  /\b[A-Z_]+=\S/,
  /\s>\s/,
  /(?:^|\s)[-\u2010-\u2015\u2212]{1,2}[a-z]/,
];

export function proseProblems(text: string): string[] {
  const prose = proseOutsideFences(text)
    .replace(/^---[\s\S]*?\n---\n/, "")
    .replace(/`[^`\n]*`/g, "");
  return prose.split("\n").filter((line) => PROSE_COMMANDS.some((pattern) => pattern.test(line)));
}
