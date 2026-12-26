import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLAVE_EFECTOS, CLAVE_EFECTOS_MEDIDO } from "@/lib/apariencia/efectos";
import { CLAVES_BARRA } from "./barra-lateral";
import { anotada, LLAVES } from "./llaves";

/** Los guiones del <head> corren antes que la app y leen aparte: solo llaves del equipo. */
const DEL_HEAD: Record<string, readonly string[]> = {
  "src/lib/apariencia/efectos.ts": [CLAVE_EFECTOS, CLAVE_EFECTOS_MEDIDO],
  "src/lib/navegacion/barra-lateral.ts": Object.values(CLAVES_BARRA),
  "src/componentes/ui/BotonPlegarBarra.tsx": Object.values(CLAVES_BARRA),
};
const LA_PIEZA = "src/lib/navegacion/pestana.ts";
/** Archivos de terceros, copiados al compilar. */
const AJENOS = /^public\/(ocr|pdfjs)\//;

const archivos = ["src", "public"].flatMap((raiz) =>
  readdirSync(raiz, { recursive: true, encoding: "utf8" })
    .map((f) => join(raiz, f))
    .filter((f) => /\.(ts|tsx|js|mjs|html)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter((f) => !AJENOS.test(f)),
);
const codigo = (f: string) =>
  readFileSync(f, "utf8")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))
    .map((l) => l.replace(/\s\/\/ .*$/, ""))
    .join("\n");
const con = (que: RegExp) => archivos.filter((f) => que.test(codigo(f)));

describe("todo lo que se guarda en el navegador está anotado", () => {
  it("sessionStorage y localStorage solo se usan por casilla()", () => {
    expect(con(/\b(session|local)Storage\b/).sort()).toEqual(
      [LA_PIEZA, ...Object.keys(DEL_HEAD)].sort(),
    );
  });

  it("los guiones del <head> solo leen llaves del equipo", () => {
    for (const llave of Object.values(DEL_HEAD).flat())
      expect(anotada(llave), llave).toMatchObject({ de: "equipo" });
  });

  it("las cachés tienen nombre anotado, y son del equipo", () => {
    const nombres = con(/\bcaches\b/).flatMap((f) =>
      [...codigo(f).matchAll(/const CACHE\w* = "([^"]+)"/g)].map((m) => m[1]),
    );
    expect([...new Set(nombres)].sort()).toEqual(
      LLAVES.filter((x) => x.en === "cache")
        .map((x) => x.llave)
        .sort(),
    );
    for (const f of con(/\bcaches\b/))
      expect(codigo(f), f).not.toMatch(/\bopen\(\s*(?!CACHE)|caches\[/);
    for (const x of LLAVES) if (x.en === "cache") expect(x.de).toBe("equipo");
  });

  it("no hay bases de datos del navegador", () => {
    expect(con(/\b(indexedDB|openDatabase|navigator\.storage)\b/)).toEqual([]);
  });

  it("cada llave se usa, y ninguna cae en dos renglones", () => {
    const todo = archivos
      .filter((f) => !f.endsWith("navegacion/llaves.ts"))
      .map(codigo)
      .join("\n");
    for (const { llave } of LLAVES) {
      expect(todo, llave).toContain(llave.replace("*", ""));
      expect(anotada(llave)?.llave).toBe(llave);
    }
    expect(new Set(LLAVES.map((x) => x.llave)).size).toBe(LLAVES.length);
  });

  it("lo que nadie anotó no pasa por ser del equipo", () => {
    expect(anotada("algo-nuevo")).toBeNull();
    expect(anotada("embudo")).toBeNull();
    expect(anotada("embudo:alta")).toMatchObject({ de: "persona" });
  });
});
