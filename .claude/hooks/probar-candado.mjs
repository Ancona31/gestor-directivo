// Prueba del candado del Project Manager: node .claude/hooks/probar-candado.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, mkdirSync, symlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const R = mkdtempSync(tmpdir() + "/candado-");
mkdirSync(R + "/docs/mando", { recursive: true });
mkdirSync(R + "/src");
symlinkSync("../../src", R + "/docs/mando/enlace");
spawnSync("git", ["init", "-q", "-b", "mando", R]);
mkdirSync(R + "/bin");
// GitHub de mentira: el PR 13 va a main y los demás a develop.
writeFileSync(R + "/bin/gh", `#!/bin/sh\ncase "$2" in */13) echo main;; *) echo develop;; esac\n`, {
  mode: 0o755,
});
const rama = (r) => spawnSync("git", ["-C", R, "symbolic-ref", "HEAD", "refs/heads/" + r]);
const B = (c) => ["Bash", { command: c }],
  W = (f) => ["Write", { file_path: f }];
// Herramientas suyas con nombre parecido a una detenida: pasan en el filtro y en el programa.
const LIBRES = [
  "ReadNotifications", "ReadMcpResourceTool", "ReadMcpResourceDirTool", "TaskCreate", "TaskUpdate",
  "TaskList", "TaskGet", "TaskStop", "WrapUp", "ToolSearch", "SendMessage", "ListAgents",
  "AskUserQuestion", "Glob", "mcp__claude-code-remote__send_message",
  "mcp__claude-code-remote__get_session", "mcp__claude-code-remote__create_session",
  "mcp__claude-code-remote__archive_session", "mcp__claude-code-remote__list_events",
  "mcp__claude-code-remote__send_later", "mcp__memory__memory_read",
];
const ok = [
  ...LIBRES.map((h) => [h, {}]),
  W(R + "/docs/mando/TABLERO.md"),
  W("docs/mando/nuevo/x.md"),
  B("git fetch origin mando && git show origin/mando:docs/mando/INDICE.md | head -20"),
  B("git add docs/mando/PLAN.md"),
  B(`git commit -m "Tablero: fase 1 (lista); sigue 2 > 3"`),
  B("git push -u origin mando"),
  B("git switch mando"),
  B("gh api repos/a/b/pulls?state=open --jq .[].number"),
  B("gh api -X PUT repos/a/b/pulls/12/merge -f merge_method=merge"),
  B("grep -rn alergias docs/mando"),
  B("cat docs/mando/TABLERO.md | grep Base"),
  B("head -n 20 docs/estado/modulos/piso.md"),
  B("git show origin/develop:docs/estado/modulos/piso.md | head -40"),
  B("git show --stat HEAD"),
  B("git diff --name-only origin/develop"),
  B("git diff -- docs/mando"),
  B("ls src"),
  B("gh api repos/a/b/pulls/12/files --jq .[].filename"),
  B("gh api repos/a/b/commits/abc/check-runs?per_page=100 --jq .check_runs[].name"),
  ["Read", { file_path: R + "/docs/mando/TABLERO.md" }],
  ["Read", { file_path: "/root/.claude/resultado.txt" }],
  ["Grep", { pattern: "x", path: "docs/mando" }],
  B("git log --oneline -5"),
  B("git branch --show-current"),
  B("git ls-files src/lib"),
  B("git add docs/mando"),
  B("git log -3 2>/dev/null | head -2 2>&1"),
  B("git pull origin mando"),
];
const no = [
  ["Read", { file_path: R + "/src/a.ts" }],
  ["Read", { file_path: R + "/docs/maquetas/x.html" }],
  ["Read", { file_path: R + "/docs/mando/enlace/a.ts" }],
  ["Grep", { pattern: "x" }],
  ["Grep", { pattern: "x", path: "src" }],
  ["Agent", { prompt: "x" }],
  ["mcp__claude-code-remote__list_sessions", {}],
  ["mcp__claude-artifacts__read_artifact", { slug: "x" }],
  B("cat src/a.ts"),
  B("cat src/*.ts"),
  B("cd src; cat a.ts"),
  B("grep -rn alergias src/lib"),
  B("grep -rn alergias"),
  B("git show origin/develop:src/a.ts"),
  B("git show origin/develop:docs/mando/../../src/a.ts"),
  B("git show HEAD"),
  B("git diff origin/develop"),
  B("git log -p -3"),
  B("gh api repos/a/b/pulls/12"),
  B("gh api repos/a/b/pulls/12/files --jq .[].patch"),
  B("gh api repos/a/b/contents/src/a.ts --jq .content"),
  B("gh api repos/a/b/pulls/12 -H Accept:application/vnd.github.diff"),
  W(R + "/src/a.ts"),
  W(R + "/docs/mando/../../src/a.ts"),
  W(R + "/docs/mando/enlace/a.ts"),
  W("/tmp/x.ts"),
  W(R + "/.claude/settings.json"),
  B("sed -i s/a/b/ src/a.ts"),
  B("echo hola > src/a.ts"),
  B("cat <<E\nx\nE"),
  B('python3 -c "x"'),
  B("ls; node x.js"),
  B("ls $(rm -rf x)"),
  B("git add -A"),
  B("git add docs/mando/../../src/a.ts"),
  B("git commit -am x"),
  B("git push origin develop"),
  B("git push origin mando:develop"),
  B("git push --force origin mando"),
  B("git apply p.diff"),
  B("git -c alias.x=!sh x"),
  B("git diff --output=src/a.ts"),
  B("git checkout develop -- src"),
  B("gh api -X PUT repos/a/b/contents/src/a.ts -f content=x"),
  B("gh pr merge 3"),
  B("npm run build"),
  B("X=x ls"),
  B("gh api -X PUT repos/a/b/pulls/13/merge -f merge_method=merge"),
  B("gh api -X GET repos/a/b/pulls/12 --method DELETE"),
  B("git add docs/mandos/x"),
  B("ls 2>src/a.ts"),
  B("git switch develop"),
  B("git switch -c otra mando"),
  B("git switch --detach mando"),
  B("git branch -m mando otra"),
  B("git branch otra"),
  ["mcp__claude-artifacts__publish_files", {}],
  ["Edit", {}],
];
const run = ([t, i]) =>
  spawnSync("node", [new URL("candado-pm.mjs", import.meta.url).pathname], {
    input: JSON.stringify({ tool_name: t, tool_input: i, cwd: R }),
    env: { PATH: R + "/bin:" + process.env.PATH, CLAUDE_PROJECT_DIR: R },
  }).status;
let f = 0;
const { matcher } = JSON.parse(readFileSync(new URL("../settings.json", import.meta.url))).hooks
  .PreToolUse[0];
const filtro = new RegExp(matcher);
for (const h of LIBRES)
  if (filtro.test(h)) {
    f++;
    console.log("el filtro no debía coincidir", h);
  }
for (const [h] of no)
  if (!filtro.test(h)) {
    f++;
    console.log("el filtro debía coincidir", h);
  }
for (const c of ok)
  if (run(c) !== 0) {
    f++;
    console.log("debía pasar", c);
  }
for (const c of no)
  if (run(c) !== 2) {
    f++;
    console.log("debía detener", c);
  }
rama("develop");
for (const c of [...ok, ...no])
  if (run(c) !== 0) {
    f++;
    console.log("otra sesión detenida", c);
  }
console.log(ok.length, "permitidas,", no.length, "detenidas, fallas:", f);
rmSync(R, { recursive: true });
process.exit(f ? 1 : 0);
