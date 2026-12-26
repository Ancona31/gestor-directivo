import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clasificar, esCompleta } from "../clasificar-cambios.mjs";

const GUION = fileURLToPath(new URL("../clasificar-cambios.mjs", import.meta.url));
const REPO = fileURLToPath(new URL("../..", import.meta.url));

describe("clasificar un PR", () => {
  it.each([
    ["texto", ["docs/a.md", "docs/estado/año ñ.md"], true, false],
    ["texto de la base", ["supabase/tests/LEEME.md"], true, false],
    ["docs con imágenes", ["docs/a.md", "docs/capturas/a.png"], false, false],
    ["ganchos", [".claude/hooks/limite-sesion.mjs"], false, false],
    ["docs y código", ["docs/a.md", "src/x.ts"], false, false],
    ["e2e", ["e2e/a.spec.ts", "playwright.config.ts"], false, false],
    ["otro guion", ["scripts/humo.mjs"], false, false],
    ["guion de la base", ["scripts/bd-local.sh"], false, true],
    ["el CI", [".github/workflows/ci.yml"], false, true],
    ["migración y código", ["src/x.ts", "supabase/migrations/1.sql"], false, true],
    ["prueba SQL", ["supabase/tests/a.sql"], false, true],
    ["worker", ["worker/src/a.ts"], false, true],
    ["nombre parecido", ["src/supabase/a.ts", "src/lib/bd.sh"], false, false],
    ["avisos de terceros", ["docs/a.md", "AVISOS-DE-TERCEROS.md"], false, false],
    ["LEEME de un caso", ["scripts/pruebas/casos/frontera/LEEME.md"], false, false],
    ["texto dentro del código", ["src/lib/textos/aviso.md"], false, false],
    ["README de una carpeta", ["worker/README.md", "README.md", "CLAUDE.md"], true, false],
    ["nada", [], false, true],
  ])("%s", (_, archivos, solo_texto, sql) => {
    expect(clasificar(archivos)).toEqual({ solo_texto, completa: false, sql });
  });
  it("completa corre todo aunque solo cambie texto", () => {
    expect(clasificar(["a.md"], { completa: true })).toEqual({
      solo_texto: false,
      completa: true,
      sql: true,
    });
  });
});

it.each([
  ["schedule", "develop", "", true],
  ["workflow_dispatch", "develop", "", true],
  ["push", "main", "", true],
  ["push", "develop", "", false],
  ["pull_request", "9/merge", "", false],
  ["pull_request", "9/merge", "bug", false],
  ["pull_request", "9/merge", "pruebas-completas", true],
])("%s en %s con la etiqueta «%s»: completa = %s", (evento, rama, ETIQUETA, completa) => {
  expect(esCompleta({ GITHUB_EVENT_NAME: evento, GITHUB_REF_NAME: rama, ETIQUETA })).toBe(completa);
});

describe("en un PR de verdad", () => {
  let raiz;
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=x", "-c", "user.email=x@example.com", ...a], {
      cwd: raiz,
      stdio: "pipe",
    });
  const escribir = (a, texto = a.repeat(20)) => {
    mkdirSync(dirname(join(raiz, a)), { recursive: true });
    writeFileSync(join(raiz, a), texto);
  };
  const guardar = () => (git("add", "-A"), git("commit", "-q", "--no-gpg-sign", "-m", "x"));
  const correr = (evento = "pull_request", etiqueta = "", antes = "") => {
    const salida = join(raiz, ".git/salida");
    const { status } = spawnSync("node", [GUION], {
      cwd: raiz,
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: evento,
        GITHUB_REF_NAME: "develop",
        ETIQUETA: etiqueta,
        ANTES: antes,
        GITHUB_OUTPUT: salida,
      },
    });
    expect(status).toBe(0);
    return readFileSync(salida, "utf8");
  };

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), "clasificar-"));
    git("init", "-q");
    escribir("src/a.ts");
    escribir("docs/b.md");
    guardar();
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it("mover código a docs cuenta como código", () => {
    mkdirSync(join(raiz, "docs"), { recursive: true });
    git("mv", "src/a.ts", "docs/a.ts");
    guardar();
    expect(correr()).toBe("solo_texto=false\ncompleta=false\nsql=false\n");
  });
  it("borrar código cuenta como código; borrar un texto, no", () => {
    git("rm", "-q", "docs/b.md");
    guardar();
    expect(correr()).toBe("solo_texto=true\ncompleta=false\nsql=false\n");
    git("rm", "-q", "src/a.ts");
    guardar();
    rmSync(join(raiz, ".git/salida"));
    expect(correr()).toBe("solo_texto=false\ncompleta=false\nsql=false\n");
  });
  it("de noche o con la etiqueta corre todo aunque solo cambie texto", () => {
    escribir("docs/c.md");
    guardar();
    const todo = "solo_texto=false\ncompleta=true\nsql=true\n";
    expect(correr("schedule")).toBe(todo);
    rmSync(join(raiz, ".git/salida"));
    expect(correr("pull_request", "pruebas-completas")).toBe(todo);
  });
  it("al unir a develop, lo mismo que en su PR; si el push trae más de un commit, también la base", () => {
    const antes = String(git("rev-parse", "HEAD")).trim();
    escribir("src/c.ts");
    guardar();
    expect(correr("push", "", antes)).toBe("solo_texto=false\ncompleta=false\nsql=false\n");
    rmSync(join(raiz, ".git/salida"));
    escribir("src/d.ts");
    guardar();
    expect(correr("push", "", antes)).toBe("solo_texto=false\ncompleta=false\nsql=true\n");
  });
  it("sin poder comparar (no hay HEAD^1) corre también la base", () => {
    expect(correr()).toBe("solo_texto=false\ncompleta=false\nsql=true\n");
  });
});

const rastreados = (...rutas) =>
  execFileSync("git", ["ls-files", "-z", "--", ...rutas], { cwd: REPO, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
const COMENTARIO = /^\s*(\/\/|\*|\/\*|--|#)/;
/** Renglones de código de cada archivo que cumplen `busca`, como «archivo: renglón». */
const buscar = (archivos, busca) =>
  archivos.flatMap((a) =>
    readFileSync(join(REPO, a), "utf8")
      .split("\n")
      .filter((l) => !COMENTARIO.test(l) && busca(l))
      .map((l) => `${a}: ${l.trim().slice(0, 120)}`),
  );

it("ningún .md que lean la app o las pruebas cuenta como puro texto", () => {
  const textos = rastreados("*.md").filter((a) => clasificar([a]).solo_texto);
  const codigo = rastreados("*.ts", "*.tsx", "*.mjs", "*.mts", "*.js", "*.sh", "*.yml").filter(
    (a) => !a.startsWith("docs/") && !a.startsWith(".claude/"),
  );
  // Un texto que es, entero, la ruta (o el final de la ruta) de un .md del repo.
  const nombra = (renglon) =>
    [...renglon.matchAll(/["'`]((?:[\w.-]+\/)*[\w.-]+\.md)["'`]/g)].some(([, ruta]) => {
      const limpia = ruta.replace(/^(\.{1,2}\/)+/, "");
      return textos.some((t) => t === limpia || t.endsWith(`/${limpia}`));
    });
  expect(textos.length).toBeGreaterThan(50);
  expect(nombra('readFileSync("../README.md")')).toBe(true);
  expect(buscar(codigo, nombra).filter((l) => !l.startsWith("scripts/pruebas/clasificar"))).toEqual(
    [],
  );
});

it("nada de la app, de e2e, de las pruebas de base ni del worker lee docs/, .claude/ ni los guiones de medir", () => {
  const LEE =
    /(readFile|readdir|createReadStream|import|from |require|\\ir? |\bcat |\bnode |\bbash |-f ).*(docs|\.claude|scripts\/rendimiento)\//;
  const rutas = ["src", "e2e", "worker", "supabase", "playwright.config.ts", "next.config.ts"];
  const guiones = ["scripts/*.sh", "scripts/*.mjs", "scripts/lib"];
  const archivos = rastreados(...rutas, ...guiones)
    .filter((a) => /\.(ts|tsx|mjs|js|sh|sql)$/.test(a))
    // Las *.test.* corren en «verificar»; las capturas a mano comparan contra docs/maquetas y el CI
    // no las corre.
    .filter((a) => !/\.test\.\w+$|^e2e\/capturas-/.test(a));
  expect(buscar(archivos, (l) => LEE.test(l))).toEqual([]);
});
