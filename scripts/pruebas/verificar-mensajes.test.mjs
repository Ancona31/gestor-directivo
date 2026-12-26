import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RE_MARCA } from "../verificar-mensajes.mjs";

const GUION = resolve("scripts/verificar-mensajes.mjs");
const GUARDADOS = resolve("scripts/verificar-guardados.mjs");
let repo;
const git = (...a) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Prueba",
      "-c",
      "user.email=p@ejemplo.test",
      "-c",
      "commit.gpgsign=false",
      ...a,
    ],
    { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
const commit = (mensaje) => git("commit", "-q", "--allow-empty", "-m", mensaje);
/** Como en un PR: HEAD es la unión, HEAD^1 la rama destino y HEAD^2 la del PR. */
const unir = () => {
  git("checkout", "-q", "--detach", "develop");
  git("merge", "-q", "--no-ff", "-m", "unión", "pr");
};
const correr = (extra = {}) =>
  spawnSync("node", [GUION], {
    cwd: repo,
    encoding: "utf8",
    env: { PATH: process.env.PATH, BASE_REF: "HEAD^1", PUNTA: "HEAD^2", ...extra },
  });

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "mensajes-"));
  git("init", "-q", "-b", "develop");
  commit("inicio");
  git("checkout", "-q", "-b", "pr");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("marca que se salta el CI", () => {
  it.each(["[skip ci]", "[ci skip]", "[no ci]", "[skip actions]", "[actions skip]", "[Skip CI]"])(
    "reconoce %s",
    (m) => expect(RE_MARCA.test(`Relevo al día ${m}`)).toBe(true),
  );
  it("reconoce el renglón skip-checks", () =>
    expect(RE_MARCA.test("Relevo\n\n\nskip-checks: true")).toBe(true));
  it.each(["CI: no saltar pruebas", "skip ci", "Quita [ci]", "usa skip-checks: true con cuidado"])(
    "deja pasar «%s»",
    (m) => expect(RE_MARCA.test(m)).toBe(false),
  );

  it("un commit de en medio la trae: falla y dice cuál", () => {
    commit("Relevo [skip ci]");
    commit("Arreglo");
    unir();
    const r = correr();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Relevo [skip ci]");
    expect(r.stderr).not.toContain("Arreglo");
  });
  it("sin la marca, pasa; en el título del PR, falla", () => {
    commit("Arreglo");
    unir();
    expect(correr().status).toBe(0);
    expect(correr({ TITULO: "Arreglo [no ci]" }).status).toBe(1);
  });
  it("la que ya estaba en develop no cuenta", () => {
    commit("Arreglo");
    git("checkout", "-q", "develop");
    commit("Vieja [skip ci]");
    git("checkout", "-q", "pr");
    git("merge", "-q", "-m", "Une develop", "develop");
    unir();
    expect(correr().status).toBe(0);
  });
});

describe("la lista de guardados se compara con el develop de la misma corrida", () => {
  const LISTA = "scripts/guardados-permitidos.json";
  const real = JSON.parse(readFileSync(LISTA, "utf8"));
  const [modulo] = Object.keys(real.funciones);
  const guardar = (quitar, mensaje) => {
    const lista = structuredClone(real);
    for (const m of Object.keys(lista.funciones))
      lista.funciones[m] = lista.funciones[m].filter((f) => f !== quitar);
    writeFileSync(join(repo, "lista.json"), JSON.stringify(lista));
    execFileSync("mkdir", ["-p", join(repo, "scripts"), join(repo, "src")]);
    writeFileSync(join(repo, LISTA), JSON.stringify(lista));
    git("add", "-A");
    commit(mensaje);
  };
  const revisar = (base) =>
    spawnSync("node", [GUARDADOS, "--raiz", repo], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, BASE_REF: base },
    });
  const otra = Object.values(real.funciones).flat()[0];

  it("develop bajó la lista después de armar la corrida: no es culpa del PR", () => {
    expect(modulo).toBeTruthy();
    git("checkout", "-q", "develop");
    guardar(null, "lista");
    git("checkout", "-q", "-B", "pr");
    commit("Arreglo");
    unir();
    git("branch", "corrida");
    git("checkout", "-q", "develop");
    guardar(otra, "develop baja la lista");
    git("checkout", "-q", "corrida");
    expect(revisar("develop").stderr).toContain(`${otra}: se agregó`); // Como fallaba.
    expect(revisar("HEAD^1").stderr).not.toContain("se agregó");
  });
  it("el PR sí la sube: falla", () => {
    git("checkout", "-q", "develop");
    guardar(otra, "lista corta");
    git("checkout", "-q", "-B", "pr");
    guardar(null, "el PR la sube");
    unir();
    const r = revisar("HEAD^1");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${otra}: se agregó`);
  });
});
