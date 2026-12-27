import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  buscarCache,
  contarZona,
  contarZonaFija,
  funcionesConHospital,
  HOSPITAL_PERMITIDO,
  MIGRACIONES_ANTERIORES_A_LA_REGLA,
  numeroDeMigracion,
  revisarRaiz,
  ULTIMA_MIGRACION,
  ZONA_FIJA_PERMITIDA,
  ZONA_PERMITIDA_SRC,
} from "../verificar-aislamiento.mjs";

const GUION = fileURLToPath(new URL("../verificar-aislamiento.mjs", import.meta.url));
const RAIZ_REPO = fileURLToPath(new URL("../..", import.meta.url));
const ZONA = "America/" + "Merida";

const raices = [];
afterEach(() => {
  while (raices.length) rmSync(raices.pop(), { recursive: true, force: true });
});

/** Repo de juguete con los archivos dados ({ruta: contenido}). */
function repo(archivos) {
  const raiz = mkdtempSync(join(tmpdir(), "aislamiento-"));
  raices.push(raiz);
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), contenido);
  }
  return raiz;
}

const opciones = {
  permitidos: { "src/lib/fechas.ts": 2 },
  zonaFija: {},
  ultimaMigracion: 10,
  anteriores: new Set(["0012_de_otra_rama.sql"]),
  hospitalPermitido: {},
};

describe("buscarCache", () => {
  it.each([
    ['"use cache";', '"use cache"'],
    ["'use cache: remote';", '"use cache"'],
    ["`use cache: private`", '"use cache"'],
    ["cacheTag(`censo`);", "cacheTag"],
    ['import { cacheTag as etiqueta } from "next/cache";', "cacheTag"],
    ["const f = unstable_cache(async () => 1);", "unstable_cache"],
    ["revalidateTag('censo')", "revalidateTag"],
    ["// no usar revalidateTag aquí", "revalidateTag"],
  ])("marca %s", (linea, uso) => {
    expect(buscarCache(linea)).toEqual([{ linea: 1, uso }]);
  });

  it("no marca cache() de React ni nombres parecidos", () => {
    const texto = [
      'import { cache } from "react";',
      "export const leer = cache(async () => 1);",
      'const nota = "use caché local";',
      "revalidatePath('/censo');",
      "miCacheTag(1);",
    ].join("\n");
    expect(buscarCache(texto)).toEqual([]);
  });
});

describe("contarZona y numeroDeMigracion", () => {
  it("cuenta cada aparición del literal", () => {
    expect(contarZona(`a ${ZONA} b '${ZONA}'`)).toBe(2);
    expect(contarZona("America/Mexico_City")).toBe(0);
  });
  it("lee el número de la migración", () => {
    expect(numeroDeMigracion("0169_algo.sql")).toBe(169);
    expect(numeroDeMigracion(".gitkeep")).toBeNull();
  });
});

describe("contarZonaFija", () => {
  it("cuenta los de zona fija, no los que piden la zona ni el dato fechaBitacora", () => {
    expect(contarZonaFija("import { paredMerida, ZONA_HORARIA } from './fechas';")).toBe(2);
    expect(contarZonaFija("fechaBitacora(ahora); censo.fechaBitacora; f(fechaBitacora);")).toBe(1);
    expect(contarZonaFija("fechaEn(ahora, zona); paredEnZona(ahora, zona);")).toBe(0);
    expect(contarZonaFija(" * usa fechaMerida(x)\n// hoyMerida()")).toBe(0);
  });
});

describe("funcionesConHospital", () => {
  it.each([
    ["export async function subir(servicioId: string) {}", ["subir"]],
    ["export async function subir(entrada: { tipo: string; servicioId?: string }) {}", ["subir"]],
    ["export const subir = async (unidad_id: string) => 1;", ["subir"]],
    ["export const subir = <T,>(p: T, hospital: string) => 1;", ["subir"]],
    ["async function subir(p_unidad: string) {}\nexport { subir };", ["subir"]],
    [
      "interface Dueno { unidadId: string }\ntype Datos = Dueno & { a: 1 };\nexport function subir(d: Datos) {}",
      ["subir"],
    ],
  ])("marca %s", (texto, nombres) => {
    expect(funcionesConHospital(texto)).toEqual(nombres);
  });

  it.each([
    "async function interna(servicioId: string) {}",
    "export async function deLaSesion(cliente: Cliente) { const x = { servicioId: 1 }; }",
    "export function lee(id: string): { hospital: string } { return { hospital: id }; }",
    "// export function vieja(servicioId: string) {}\nexport const a = 1;",
    "/* unidad: x */ export const sumar = (a: number) => a;",
  ])("no marca %s", (texto) => {
    expect(funcionesConHospital(texto)).toEqual([]);
  });
});

describe("revisarRaiz", () => {
  it("verde: archivos permitidos sin pasar su tope, migraciones viejas y de la otra rama", () => {
    const raiz = repo({
      "src/lib/fechas.ts": `const Z = "${ZONA}"; // ${ZONA}`,
      "src/app/page.tsx": 'import { cache } from "react";',
      "supabase/migrations/0005_vieja.sql": `select '${ZONA}';`,
      "supabase/migrations/0012_de_otra_rama.sql": `select '${ZONA}';`,
      "supabase/migrations/0013_nueva.sql": "select app.fecha_merida(now());",
    });
    expect(revisarRaiz(raiz, opciones)).toEqual({ hallazgos: [], avisos: [] });
  });

  it("rojo: caché, archivo nuevo con la zona, tope superado y migración nueva", () => {
    const raiz = repo({
      "src/lib/fechas.ts": `${ZONA} ${ZONA} ${ZONA}`,
      "src/componentes/Nuevo.tsx": `"use cache";\nconst z = "${ZONA}";`,
      "src/lib/datos.ts": "\n\nexport const x = unstable_cache(f);",
      "supabase/migrations/0005_vieja.sql": `select '${ZONA}';`,
      "supabase/migrations/0011_nueva.sql": `select now() at time zone '${ZONA}';`,
    });
    const { hallazgos } = revisarRaiz(raiz, opciones);
    expect(hallazgos.map((h) => `${h.archivo}${h.linea ? `:${h.linea}` : ""}`).sort()).toEqual([
      "src/componentes/Nuevo.tsx",
      "src/componentes/Nuevo.tsx:1",
      "src/lib/datos.ts:3",
      "src/lib/fechas.ts",
      "supabase/migrations/0011_nueva.sql",
    ]);
    expect(hallazgos.find((h) => h.archivo === "src/lib/fechas.ts").motivo).toMatch(
      /3 veces \(permitidas: 2\)/,
    );
  });

  it("rojo: una migración nueva que llama a app.fecha_merida o app.fecha_bitacora (fuera de comentarios)", () => {
    const raiz = repo({
      "supabase/migrations/0013_nueva.sql": "select app.fecha_merida(now());",
      "supabase/migrations/0014_comentario.sql": "-- antes: app.fecha_bitacora(now())\nselect 1;",
      "supabase/migrations/0015_bitacora.sql":
        "select app.fecha_bitacora (now()), app.fecha_merida(now());",
    });
    const { hallazgos } = revisarRaiz(raiz, { ...opciones, ultimaMigracionFechas: 12 });
    expect(hallazgos.map((h) => h.archivo)).toEqual([
      "supabase/migrations/0013_nueva.sql",
      "supabase/migrations/0015_bitacora.sql",
    ]);
    expect(hallazgos[1].motivo).toMatch(/^2 llamadas/);
  });

  it("avisa (sin fallar) cuando un archivo permitido bajó o ya no tiene el literal", () => {
    const raiz = repo({ "src/lib/fechas.ts": ZONA });
    const r = revisarRaiz(raiz, {
      ...opciones,
      permitidos: { "src/lib/fechas.ts": 2, "src/x.ts": 1 },
    });
    expect(r.hallazgos).toEqual([]);
    expect(r.avisos).toHaveLength(2);
  });

  it("ayudantes de zona fija: rojo uno nuevo o de más; avisa si bajan; las pruebas no cuentan", () => {
    const uso = "const hoy = fechaMerida(new Date());";
    const raiz = repo({
      "src/viejo.ts": uso,
      "src/mas.ts": `${uso}\n${uso}`,
      "src/nuevo.tsx": uso,
      "src/menos.ts": "// antes: fechaMerida(x)",
      "src/algo.test.ts": uso,
    });
    const zonaFija = { "src/viejo.ts": 1, "src/mas.ts": 1, "src/menos.ts": 1 };
    const r = revisarRaiz(raiz, { ...opciones, permitidos: {}, zonaFija });
    expect(r.hallazgos.map((h) => h.archivo).sort()).toEqual(["src/mas.ts", "src/nuevo.tsx"]);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/^src\/menos\.ts: .* bajó a 0 \(lista: 1\)/);
  });

  it("rojo: caché o zona fija en worker/, y el hospital por parámetro donde no hay políticas", () => {
    const recibe = "export async function subir(servicioId: string) {}";
    const raiz = repo({
      "worker/src/zona.ts": `export const z = "${ZONA}";`,
      "worker/src/cola.ts": recibe,
      "worker/pruebas/ayudas.ts": recibe,
      "src/lib/servidor/privilegiado/nueva.ts": recibe,
      "src/lib/servidor/privilegiado/nueva.test.ts": recibe,
      "src/lib/servidor/privilegiado/exenta.ts": recibe,
      "src/lib/datos/con-politicas.ts": recibe,
    });
    const r = revisarRaiz(raiz, {
      ...opciones,
      hospitalPermitido: {
        "src/lib/servidor/privilegiado/exenta.ts: subir": "razón",
        "src/lib/servidor/privilegiado/borrada.ts: subir": "razón",
      },
    });
    expect(r.hallazgos.map((h) => h.archivo).sort()).toEqual([
      "src/lib/servidor/privilegiado/nueva.ts: subir",
      "worker/src/cola.ts: subir",
      "worker/src/zona.ts",
    ]);
    expect(r.avisos.filter((a) => a.includes("HOSPITAL_PERMITIDO"))).toHaveLength(1);
  });

  it("el guion sale con 0 y 1", () => {
    const limpio = repo({ "src/a.ts": "export const a = 1;" });
    const sucio = repo({ "src/a.ts": "revalidateTag('x');" });
    const correr = (raiz) => spawnSync(process.execPath, [GUION, "--raiz", raiz]).status;
    expect(correr(limpio)).toBe(0);
    expect(correr(sucio)).toBe(1);
  });

  it("el repo real pasa y ninguna excepción sobra", () => {
    const r = revisarRaiz(RAIZ_REPO);
    expect(r.hallazgos).toEqual([]);
    expect(r.avisos.filter((a) => a.includes("HOSPITAL_PERMITIDO"))).toEqual([]);
    expect(Object.keys(HOSPITAL_PERMITIDO)).toHaveLength(4);
  });

  it("la lista congelada y el corte de migraciones son los del 2026-12-01", () => {
    // 20 al congelar; 19 desde f1-entrega-por-guardia; 18 desde m1 (EmbudoIngreso.tsx usa ZONA_HORARIA);
    // 16 desde r1 (la página de protocolo ya no escribe la zona a mano); 17 desde v1 (EmbudoProgramar).
    // 9 desde que el día es el del hospital (EmbudoIngreso.tsx y salidas.ts reciben la zona).
    // 8 desde que VisorAdjuntos.tsx recibe la zona.
    expect(Object.values(ZONA_PERMITIDA_SRC).reduce((a, b) => a + b, 0)).toBe(8);
    expect(ULTIMA_MIGRACION).toBe(168);
    // 219 al congelar (2026-12-26): solo baja.
    expect(Object.values(ZONA_FIJA_PERMITIDA).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(219);
    expect([...MIGRACIONES_ANTERIORES_A_LA_REGLA].every((m) => /^017[1-9]_/.test(m))).toBe(true);
  });
});
