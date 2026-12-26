import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fueCompleta, TRABAJOS_COMPLETA } from "../lib/github.mjs";
import { corridaCompletaDe, dejaLoMismo } from "../main-con-verde.mjs";
import {
  anotarInestables,
  entroDesde,
  leerReportes,
  pruebasInestables,
  trabajosEnRojo,
  trabajosInestables,
  ultimaEnVerde,
} from "../resultado-de-la-corrida.mjs";

const enVerde = TRABAJOS_COMPLETA.map((n) => ({
  name: n === "e2e" ? "e2e (1 de 4)" : n,
  conclusion: "success",
}));
const enCarpeta = (hacer) => {
  const raiz = mkdtempSync(join(tmpdir(), "resultado-"));
  try {
    return hacer(raiz);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
};
const crearGit = (raiz) => {
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=x", "-c", "user.email=x@example.com", ...a], {
      cwd: raiz,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const commit = (mensaje) => (
    git("commit", "-q", "--no-gpg-sign", "--allow-empty", "-m", mensaje),
    git("rev-parse", "HEAD")
  );
  git("init", "-q");
  return { git, commit };
};

describe("inestables", () => {
  it("son las que fallaron y al final pasaron, en la corrida o al repetir el trabajo", () => {
    const pruebas = (estados) =>
      Object.entries(estados).map(([nombre, estado]) => ({ nombre, estado }));
    expect(
      pruebasInestables([
        { intento: 2, pruebas: pruebas({ repetida: "expected", rota: "unexpected" }) },
        {
          intento: 1,
          pruebas: pruebas({
            bien: "expected",
            sola: "flaky",
            omitida: "skipped",
            repetida: "unexpected",
            rota: "flaky",
          }),
        },
      ]),
    ).toEqual(["repetida", "sola"]);
  });

  it("lee el reporte de Playwright y sigue si uno está roto", () =>
    enCarpeta((raiz) => {
      const poner = (nombre, texto) => {
        mkdirSync(join(raiz, nombre));
        writeFileSync(join(raiz, nombre, "resultados.json"), texto);
      };
      const spec = { file: "a.spec.ts", title: "guarda", tests: [{ status: "flaky" }] };
      const suites = [{ title: "a.spec.ts", suites: [{ title: "Censo", specs: [spec] }] }];
      poner("resultados-e2e-1-intento-1", JSON.stringify({ suites }));
      poner("resultados-e2e-2-intento-1", "{");
      expect(leerReportes(raiz)).toEqual([
        { intento: 1, pruebas: [{ nombre: "a.spec.ts › Censo › guarda", estado: "flaky" }] },
      ]);
      expect(leerReportes(join(raiz, "no-existe"))).toEqual([]);
    }));

  it("un trabajo sin reporte se anota con el paso que falló; e2e ya viene por prueba", () => {
    const falla = (name) => ({
      name,
      conclusion: "failure",
      steps: [{ name: "Pruebas SQL", conclusion: "failure" }],
    });
    const pasa = (name) => ({ name, conclusion: "success" });
    expect(
      trabajosInestables([
        [
          falla("supabase"),
          falla("e2e (1 de 4)"),
          falla("base-de-datos"),
          pasa("guardas"),
          { name: "horas", conclusion: "cancelled" },
        ],
        [pasa("supabase"), pasa("e2e (1 de 4)"), falla("base-de-datos"), pasa("horas")],
      ]),
    ).toEqual(["horas", "supabase › Pruebas SQL"]);
  });
});

describe("anotar", () => {
  const falso = (issues, comentarios) => {
    const hechas = [];
    const api = async (ruta, { metodo = "GET", cuerpo } = {}) => {
      if (metodo !== "GET") hechas.push([metodo, ruta, cuerpo.body ?? cuerpo.title]);
      if (metodo !== "GET") return { number: 7 };
      return ruta.includes("/comments") ? comentarios : issues;
    };
    return { api, hechas };
  };
  it("crea el issue la primera vez y agrega un comentario", async () => {
    const { api, hechas } = falso([], []);
    await anotarInestables(api, { corrida: 5, texto: "- a" });
    expect(hechas.map((h) => h.slice(0, 2))).toEqual([
      ["POST", "issues"],
      ["POST", "issues/7/comments"],
    ]);
  });
  it("al repetir la corrida corrige su comentario y no toca los de otras", async () => {
    const comentarios = [
      { id: 1, body: "<!-- corrida:55 -->\nx" },
      { id: 2, body: "<!-- corrida:5 -->\nx" },
    ];
    const { api, hechas } = falso([{ number: 7 }], comentarios);
    await anotarInestables(api, { corrida: 5, texto: "- a" });
    expect(hechas).toEqual([["PATCH", "issues/comments/2", "<!-- corrida:5 -->\n- a"]]);
  });
});

it("en rojo: todo lo que no acabó bien, también lo que se pasó de tiempo o no corrió", () => {
  const trabajos = Object.entries({ e2e: "failure", horas: "cancelled", supabase: "skipped" });
  expect(
    trabajosEnRojo({
      guardas: { result: "success" },
      ...Object.fromEntries(trabajos.map(([n, result]) => [n, { result }])),
    }),
  ).toEqual(["e2e", "horas (cancelled)", "supabase (skipped)"]);
});

it("lista cada PR que entró desde la última en verde, y los commits sueltos", () =>
  enCarpeta((raiz) => {
    const { commit } = crearGit(raiz);
    const verde = commit("antes (#1)");
    commit("Base: algo (#2)");
    commit("commit suelto");
    const rojo = commit("Piso: otra cosa (#3)");
    expect(entroDesde(verde, rojo, raiz).map((r) => r.replace(/ · \w+ /, " · "))).toEqual([
      "#3 · Piso: otra cosa (#3)",
      "sin PR · commit suelto",
      "#2 · Base: algo (#2)",
    ]);
  }));

describe("corrida completa en verde", () => {
  it("no lo es si un trabajo falta, se omitió o falló", () => {
    expect(fueCompleta(enVerde)).toBe(true);
    expect(fueCompleta(enVerde.slice(1))).toBe(false);
    const otra = (conclusion) => [...enVerde, { name: "e2e (2 de 4)", conclusion }];
    expect(fueCompleta(otra("skipped"))).toBe(false);
    expect(fueCompleta(otra("failure"))).toBe(false);
  });

  const api = async (ruta) =>
    ruta.startsWith("actions/workflows")
      ? {
          workflow_runs: [
            { id: 1, event: "workflow_dispatch", head_sha: "a" },
            { id: 2, event: "push", head_sha: "a" },
            { id: 3, event: "pull_request", head_sha: "a" },
            { id: 4, event: "schedule", head_sha: "a" },
          ].filter((c) => ruta.includes(`event=${c.event}&`)),
        }
      : { jobs: ruta.includes("/2/") ? enVerde.slice(1) : enVerde };
  it("la anterior de la rama: ni la de ahora, ni la de un PR, ni una a medias", async () => {
    expect((await ultimaEnVerde(api, "develop", 4)).id).toBe(1);
  });
  it("main la exige sobre ese mismo commit", async () => {
    expect((await corridaCompletaDe(api, "a")).id).toBe(4);
    expect(await corridaCompletaDe(api, "b")).toBeNull();
  });
  it("y que main no le sume nada", () =>
    enCarpeta((raiz) => {
      const { git, commit } = crearGit(raiz);
      const base = commit("base");
      const unir = () => git("merge", "-q", "--no-ff", "--no-gpg-sign", "-m", "u", "develop");
      git("checkout", "-q", "-b", "develop");
      writeFileSync(join(raiz, "a"), "a");
      git("add", "a");
      commit("a");
      git("checkout", "-q", "-b", "igual", base);
      unir();
      expect(dejaLoMismo(raiz)).toBe(true);
      git("checkout", "-q", "-b", "distinta", base);
      writeFileSync(join(raiz, "b"), "b");
      git("add", "b");
      commit("b");
      unir();
      expect(dejaLoMismo(raiz)).toBe(false);
    }));
});
