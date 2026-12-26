// Prueba del límite de sesión: node .claude/hooks/probar-limite.mjs
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const R = mkdtempSync(path.join(tmpdir(), "limite-"));
const T = path.join(R, "t.jsonl");
const git = (...a) => spawnSync("git", a, { cwd: R });
git("init", "-b", "mando");
mkdirSync(path.join(R, "docs/mando"), { recursive: true });
const uso = (n) =>
  JSON.stringify({ type: "assistant", message: { usage: { cache_read_input_tokens: n } } });
const resumen = JSON.stringify({
  type: "system",
  subtype: "compact_boundary",
  timestamp: new Date(Date.now() - 60000).toISOString(),
});
const relevo = (t) => writeFileSync(path.join(R, "docs/mando/RELEVO-PM.md"), t);
let fallas = 0;
const probar = (
  nombre,
  espera,
  lineas,
  extra = {},
  entorno = { CLAUDE_CODE_REMOTE_SESSION_ID: "cse_mia" },
) => {
  writeFileSync(T, lineas.join("\n"));
  const { status, stdout } = spawnSync(
    "node",
    [new URL("limite-sesion.mjs", import.meta.url).pathname],
    {
      input: JSON.stringify({ session_id: "s1", transcript_path: T, cwd: R, ...extra }),
      env: {
        PATH: process.env.PATH,
        TMPDIR: R,
        CLAUDE_PROJECT_DIR: R,
        ...entorno,
      },
      encoding: "utf8",
    },
  );
  // Entre herramientas nunca detiene: «avisa» si agrega el aviso a la conversación.
  const s = stdout.includes("additionalContext") && status === 0 ? "avisa" : status;
  if (s !== espera) fallas++;
  console.log(s === espera ? "bien " : "FALLA", nombre, s);
};
const PASADO = new Date(Date.now() - 60000).toISOString();
const FUTURO = new Date(Date.now() + 60000).toISOString();
const usoEn = (n, t) => uso(n).replace("{", `{"timestamp":"${t}",`);
probar("PM con espacio", 0, [usoEn(299999, PASADO)]);
probar("PM en su límite", 2, [usoEn(300000, PASADO)]);
probar("PM, segunda vuelta del mismo turno", 0, [usoEn(310000, PASADO)], {
  stop_hook_active: true,
});
relevo("x");
probar("PM que ya guardó", 0, [usoEn(310000, PASADO), usoEn(320000, FUTURO)]);
probar("PM que guardó antes de este límite", 2, [usoEn(310000, FUTURO)]);
probar("PM resumido sigue trabajando", 0, [usoEn(360000, FUTURO), resumen, usoEn(165000, FUTURO)]);
probar("PM entre herramientas: nada", 0, [usoEn(310000, FUTURO)], {
  hook_event_name: "PostToolUse",
});
git("symbolic-ref", "HEAD", "refs/heads/modulo");
const ENTRE = { hook_event_name: "PostToolUse" };
/** Un commit de relevo ya subido a origin (rama `ref`), de la sesión `quien`. */
const subir = (ref, quien, cuando, archivo = "docs/estado/modulos/piso.md") => {
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "x",
    GIT_AUTHOR_EMAIL: "x@x",
    GIT_COMMITTER_NAME: "x",
    GIT_COMMITTER_EMAIL: "x@x",
    GIT_COMMITTER_DATE: cuando,
  };
  mkdirSync(path.join(R, path.dirname(archivo)), { recursive: true });
  writeFileSync(path.join(R, archivo), String(Math.random()));
  spawnSync("git", ["add", archivo], { cwd: R, env });
  const mensaje = `Relevo\n\nClaude-Session: https://claude.ai/code/session_${quien}`;
  spawnSync("git", ["commit", "--no-gpg-sign", "-m", mensaje], { cwd: R, env });
  if (ref) git("update-ref", `refs/remotes/origin/${ref}`, "HEAD");
};
const ANTES = new Date(Date.now() - 3_600_000).toISOString();
const AHORA = new Date(Date.now() - 1000).toISOString();
const lleno = [usoEn(300000, PASADO)];
probar("módulo con espacio", 0, [usoEn(299999, PASADO)]);
probar("módulo con espacio, entre herramientas", 0, [usoEn(299999, PASADO)], ENTRE);
probar("módulo en su límite, entre herramientas", "avisa", lleno, ENTRE);
probar("recién avisado: no estorba", 0, [usoEn(309000, PASADO)], ENTRE);
probar("sigue sin guardar: se repite", "avisa", [usoEn(311000, PASADO)], ENTRE);
probar("un ayudante no recibe el aviso", 0, [usoEn(350000, PASADO)], { ...ENTRE, agent_id: "a" });
probar("módulo en su límite, al cerrar el turno", 2, lleno);
probar("otro turno sin guardar: se repite", 2, lleno);
probar("segundo cierre del mismo turno: no se detiene", 0, lleno, { stop_hook_active: true });
subir("piso", "mia", ANTES);
probar("relevo de antes del límite no cuenta", 2, lleno);
subir("piso", "otra", AHORA);
probar("relevo de otra sesión no cuenta", 2, lleno);
subir("piso", "mia", AHORA, "src/a.ts");
probar("un commit de código no cuenta", 2, lleno);
subir(null, "mia", AHORA);
probar("relevo sin subir no cuenta", 2, lleno);
git("update-ref", "refs/remotes/origin/piso", "HEAD");
probar("relevo subido", 0, lleno);
git("update-ref", "refs/remotes/github/piso", "HEAD");
git("update-ref", "-d", "refs/remotes/origin/piso");
probar("relevo subido a un remoto con otro nombre", 0, lleno);
git("update-ref", "-d", "refs/remotes/github/piso");
// Clon de una sola rama: al subir otra, git no guarda aquí la rama remota.
const REMOTO = path.join(R, "remoto.git");
git("init", "--bare", REMOTO);
git("remote", "add", "-t", "develop", "github", REMOTO);
probar("clon de una sola rama, sin subir", 2, lleno);
git("push", "github", "HEAD:refs/heads/piso");
probar("clon de una sola rama, subido", 0, lleno);
subir(null, "mia", AHORA, "src/b.ts");
git("push", "github", "HEAD:refs/heads/piso");
probar("subido, con otro commit encima", 0, lleno);
git("remote", "set-url", "github", "/no/existe");
probar("sin conexión con el remoto: se repite", 2, lleno);
git("remote", "remove", "github");
git("update-ref", "refs/remotes/origin/piso", "HEAD");
probar("computadora propia: no se pide", 0, [usoEn(700000, FUTURO)], {}, {});
probar("computadora propia, entre herramientas", 0, [usoEn(700000, FUTURO)], ENTRE, {});
probar("relevo subido, entre herramientas", 0, [usoEn(360000, PASADO)], ENTRE);
probar("muy arriba: el relevo de hace 100 mil no alcanza", 2, [...lleno, usoEn(700000, FUTURO)]);
probar("resumida, sigue trabajando", 0, [...lleno, resumen, usoEn(130000, FUTURO)]);
probar("resumida, entre herramientas", 0, [usoEn(700000, PASADO), resumen], ENTRE);
probar("resumida y otra vez en su límite", 2, [resumen, usoEn(300000, FUTURO)]);
probar("conversación ilegible no detiene", 1, [], { transcript_path: "/no/existe" });
rmSync(R, { recursive: true });
process.exit(fallas ? 1 : 0);
