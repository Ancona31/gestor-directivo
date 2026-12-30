import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  contarBase,
  contarNext,
  contarPantallas,
  destinoDe,
  medir,
  PERMITIDOS,
  revisarRaiz,
} from "../verificar-capas.mjs";

const GUION = fileURLToPath(new URL("../verificar-capas.mjs", import.meta.url));
const RAIZ_REPO = fileURLToPath(new URL("../..", import.meta.url));

const raices = [];
afterEach(() => {
  while (raices.length) rmSync(raices.pop(), { recursive: true, force: true });
});

/** Repo de juguete con los archivos dados ({ruta: contenido}). */
function repo(archivos) {
  const raiz = mkdtempSync(join(tmpdir(), "capas-"));
  raices.push(raiz);
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), contenido);
  }
  return raiz;
}

const sinLista = { permitidos: { base: {}, pantallas: {}, next: {} } };

describe("contarBase", () => {
  it.each([
    ['await cliente.schema("app").rpc("fn_ms_programar", {});', 1],
    ['const { data } = await cliente.from("personal").select("id");', 1],
    ["await cliente\n  .from(TABLA)\n  .select()", 1],
    ['cliente.storage.from("adjuntos")', 2],
  ])("cuenta %s", (texto, n) => {
    expect(contarBase(texto)).toBe(n);
  });

  it("no cuenta Array.from, Buffer.from ni comentarios", () => {
    const texto = [
      "const a = Array.from(lista);",
      'const b = Buffer.from("hola");',
      "const c = Uint8Array.from(a);",
      '// antes: cliente.rpc("x")',
      " * cliente.from('tabla')",
    ].join("\n");
    expect(contarBase(texto)).toBe(0);
  });
});

describe("imports", () => {
  it("resuelve alias y rutas relativas", () => {
    expect(destinoDe("src/lib/a/b.ts", "@/componentes/ui/x")).toBe("src/componentes/ui/x");
    expect(destinoDe("src/lib/a/b.ts", "../../app/x")).toBe("src/app/x");
    expect(destinoDe("src/lib/a/b.ts", "./c")).toBe("src/lib/a/c");
    expect(destinoDe("src/lib/a/b.ts", "react")).toBeNull();
  });

  it("cuenta imports de pantallas, también de tipos, dinámicos y relativos", () => {
    const texto = [
      'import { ordenarFilas } from "@/componentes/ui/tabla-orden";',
      'import type { Icono } from "../../componentes/ui";',
      'const m = await import("@/app/(personal)/censo/datos");',
      'export { x } from "@/lib/dominio/x";',
      '// import { y } from "@/componentes/y";',
    ].join("\n");
    expect(contarPantallas("src/lib/dominio/vista.ts", texto)).toBe(3);
  });

  it("cuenta imports de next y no los de paquetes parecidos", () => {
    const texto = [
      'import { cookies } from "next/headers";',
      'import { redirect } from "next/navigation";',
      'import type { NextRequest } from "next/server";',
      'import algo from "next-intl";',
      'import { cache } from "react";',
    ].join("\n");
    expect(contarNext(texto)).toBe(3);
  });
});

describe("revisarRaiz", () => {
  it("pasa con pantallas que llaman a lib y lib que recibe el cliente", () => {
    const raiz = repo({
      "src/app/censo/page.tsx": 'import { leer } from "@/lib/datos/censo";\nleer(cliente);\n',
      "src/lib/datos/censo.ts":
        'export const leer = (cliente) => cliente.schema("app").rpc("x");\n',
    });
    expect(revisarRaiz(raiz, sinLista)).toEqual({ hallazgos: [], avisos: [] });
  });

  it("marca una consulta nueva en una página, una acción o un componente", () => {
    const raiz = repo({
      "src/app/a/page.tsx": 'await cliente.schema("app").rpc("x");\n',
      "src/app/a/acciones.ts": 'await cliente.from("t").select();\n',
      "src/componentes/b/Lista.tsx": 'await cliente.schema("app").rpc("y");\n',
    });
    const { hallazgos } = revisarRaiz(raiz, sinLista);
    expect(hallazgos.map((h) => h.archivo).sort()).toEqual([
      "src/app/a/acciones.ts",
      "src/app/a/page.tsx",
      "src/componentes/b/Lista.tsx",
    ]);
    expect(hallazgos[0].motivo).toContain("src/lib/datos");
  });

  it("marca en src/lib un import de pantallas y uno de next", () => {
    const raiz = repo({
      "src/lib/dominio/a.ts": 'import { x } from "@/componentes/ui/x";\n',
      "src/lib/datos/b.ts": 'import { cookies } from "next/headers";\n',
    });
    const { hallazgos } = revisarRaiz(raiz, sinLista);
    expect(hallazgos.map((h) => [h.archivo, h.motivo.split(":")[0]])).toEqual([
      ["src/lib/dominio/a.ts", "src/lib importa de src/app o src/componentes"],
      ["src/lib/datos/b.ts", "src/lib importa de next/*"],
    ]);
  });

  it("respeta la lista, falla si sube y avisa si baja o desaparece", () => {
    const raiz = repo({
      "src/app/a/acciones.ts": 'cliente.rpc("x");\ncliente.rpc("y");\n',
      "src/app/b/acciones.ts": 'cliente.rpc("x");\n',
    });
    const lista = (a, b) => ({
      permitidos: { base: { "src/app/a/acciones.ts": a, "src/app/b/acciones.ts": b } },
    });
    expect(revisarRaiz(raiz, lista(2, 1))).toEqual({ hallazgos: [], avisos: [] });
    expect(revisarRaiz(raiz, lista(1, 1)).hallazgos).toHaveLength(1);
    expect(revisarRaiz(raiz, lista(3, 1)).avisos).toHaveLength(1);
    const ido = revisarRaiz(raiz, {
      permitidos: {
        base: { "src/app/a/acciones.ts": 2, "src/app/b/acciones.ts": 1, "src/app/c.ts": 4 },
      },
    });
    expect(ido.hallazgos).toEqual([]);
    expect(ido.avisos).toEqual(["src/app/c.ts: ya no falta a «base»; quítalo de la lista."]);
  });

  it("no revisa las pruebas", () => {
    const raiz = repo({
      "src/app/a/acciones.test.ts": 'cliente.rpc("x");\n',
      "src/lib/datos/b.test.ts": 'import { cookies } from "next/headers";\n',
    });
    expect(revisarRaiz(raiz, sinLista).hallazgos).toEqual([]);
  });
});

describe("el repo", () => {
  it("cumple la regla y su lista está al día (sin números de más)", () => {
    expect(medir(RAIZ_REPO)).toEqual(PERMITIDOS);
  });

  it("el guion sale con 0 aquí y con 1 ante un hallazgo", () => {
    expect(spawnSync("node", [GUION, "--raiz", RAIZ_REPO]).status).toBe(0);
    const raiz = repo({ "src/app/nueva/page.tsx": 'await cliente.schema("app").rpc("x");\n' });
    const mal = spawnSync("node", [GUION, "--raiz", raiz], { encoding: "utf8" });
    expect(mal.status).toBe(1);
    expect(mal.stderr).toContain("src/app/nueva/page.tsx");
  });
});
