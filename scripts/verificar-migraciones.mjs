#!/usr/bin/env node
// Verificador de propiedad de migraciones (AUDITORIA §3.1, MODELO-DE-DATOS §10).
//
// Estructura (siempre): supabase/migrations/ solo contiene NNNN_nombre_en_snake_case.sql,
// con número de 4 dígitos único. Los huecos en la numeración solo se avisan.
//
// Cambios respecto a la base (BASE_REF, u origin/develop):
//  - Una migración nueva debe numerarse después de la última ya fusionada; si queda antes,
//    `supabase db push` la rechazaría en staging (hueco conflictivo).
//  - En las ramas de equipo (feat/censo → a_, feat/quirurgico → b_, feat/administrativo → c_,
//    feat/indicadores → d_, y sus sub-ramas feat/censo-xxx o feat/censo/xxx) solo se agregan
//    migraciones con el prefijo del equipo tras el número, y no se modifica, borra ni renombra
//    ninguna migración fusionada. En otras ramas eso último solo se avisa.
//
// Uso: node scripts/verificar-migraciones.mjs [--dir supabase/migrations] [--base REF] [--rama NOMBRE]
import { readdirSync, existsSync } from "node:fs";
import { relative, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { baseDeComparacion, git, lineas, ramaActual } from "./lib/git.mjs";

export const EQUIPOS = { censo: "a", quirurgico: "b", administrativo: "c", indicadores: "d" };
export const PATRON_MIGRACION = /^(\d{4})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$/;
const IGNORADOS = new Set([".gitkeep"]);

/** Equipo dueño de la rama, o null si no es una rama de equipo. */
export function equipoDeRama(rama = "") {
  const m = /^feat\/(censo|quirurgico|administrativo|indicadores)(?:[/-].*)?$/.exec(rama);
  return m ? { equipo: m[1], prefijo: EQUIPOS[m[1]] } : null;
}

const numero = (nombre) => Number(PATRON_MIGRACION.exec(nombre)?.[1] ?? NaN);

/** Revisa los nombres de los archivos de la carpeta de migraciones. */
export function revisarEstructura(nombres) {
  const errores = [];
  const avisos = [];
  const porNumero = new Map();
  for (const nombre of nombres) {
    if (IGNORADOS.has(nombre)) continue;
    const m = PATRON_MIGRACION.exec(nombre);
    if (!m) {
      errores.push(`${nombre}: el nombre debe ser NNNN_nombre_en_snake_case.sql (4 dígitos).`);
      continue;
    }
    if (m[1] === "0000") errores.push(`${nombre}: la numeración empieza en 0001.`);
    porNumero.set(m[1], [...(porNumero.get(m[1]) ?? []), nombre]);
  }
  for (const [num, lista] of porNumero) {
    if (lista.length > 1) errores.push(`Número ${num} duplicado: ${lista.join(", ")}.`);
  }
  const numeros = [...porNumero.keys()].map(Number).sort((a, b) => a - b);
  const faltan = [];
  for (let n = 1; n < (numeros.at(-1) ?? 0); n++) if (!numeros.includes(n)) faltan.push(n);
  if (faltan.length) {
    avisos.push(
      `Huecos en la numeración: ${faltan.map((n) => String(n).padStart(4, "0")).join(", ")}.`,
    );
  }
  return { errores, avisos };
}

/**
 * Revisa los cambios de la rama.
 * @param {{cambios: {estado: string, nombre: string, anterior?: string}[], enBase: string[], rama: string}} p
 *   estado: A (agregado), M (modificado), D (borrado), R (renombrado, con `anterior`).
 */
export function revisarCambios({ cambios, enBase, rama }) {
  const errores = [];
  const avisos = [];
  const equipo = equipoDeRama(rama);
  const ultima = Math.max(0, ...enBase.map(numero).filter(Number.isFinite));

  for (const { estado, nombre, anterior } of cambios) {
    if (IGNORADOS.has(nombre)) continue;
    if (estado === "A" || estado === "R") {
      const n = numero(nombre);
      if (estado === "A" && Number.isFinite(n) && n <= ultima) {
        errores.push(
          `${nombre}: numerada antes de la última fusionada (${String(ultima).padStart(4, "0")}); ` +
            `renumérala después de ella o supabase db push la rechazará.`,
        );
      }
      if (equipo && !new RegExp(`^\\d{4}_${equipo.prefijo}_`).test(nombre)) {
        errores.push(
          `${nombre}: en ${rama} (equipo ${equipo.equipo}) las migraciones llevan el prefijo ` +
            `"${equipo.prefijo}_" tras el número, p. ej. ${String(ultima + 1).padStart(4, "0")}_${equipo.prefijo}_nombre.sql.`,
        );
      }
    }
    if (estado !== "A") {
      const fusionada = estado === "R" ? anterior : nombre;
      const verbo = { M: "modifica", D: "borra", R: "renombra" }[estado] ?? "cambia";
      const texto = `${fusionada}: esta rama ${verbo} una migración ya fusionada; crea una nueva.`;
      (equipo ? errores : avisos).push(texto);
    }
  }
  return { errores, avisos };
}

/** Lee de git la base y los cambios de la carpeta `dir` (relativa a la raíz del repo). */
function leerCambios(raizRepo, dir, base) {
  const mergeBase = git(["merge-base", base, "HEAD"], raizRepo).trim();
  let enBase = [];
  try {
    enBase = lineas(git(["ls-tree", "--name-only", `${mergeBase}:${dir}`], raizRepo));
  } catch {
    // La carpeta no existía en la base: todo es nuevo.
  }
  const cambios = lineas(git(["diff", "--name-status", "-M", mergeBase, "--", dir], raizRepo)).map(
    (linea) => {
      const [estado, a, b] = linea.split("\t");
      return estado.startsWith("R")
        ? { estado: "R", anterior: basename(a), nombre: basename(b) }
        : { estado: estado[0], nombre: basename(a) };
    },
  );
  for (const nuevo of lineas(
    git(["ls-files", "--others", "--exclude-standard", "--", dir], raizRepo),
  )) {
    cambios.push({ estado: "A", nombre: basename(nuevo) });
  }
  return { enBase, cambios };
}

function opcion(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function principal() {
  const dirAbs = resolve(opcion("dir") ?? "supabase/migrations");
  if (!existsSync(dirAbs)) {
    console.log(`No existe ${dirAbs}; nada que verificar.`);
    return 0;
  }
  const raizRepo = git(["rev-parse", "--show-toplevel"], dirAbs).trim();
  const dir = relative(raizRepo, dirAbs) || ".";
  const rama = opcion("rama") ?? ramaActual(raizRepo);
  const base = baseDeComparacion(raizRepo, opcion("base") ?? process.env.BASE_REF);

  const estructura = revisarEstructura(readdirSync(dirAbs));
  let cambios = { errores: [], avisos: [] };
  if (base) {
    cambios = revisarCambios({ ...leerCambios(raizRepo, dir, base), rama });
  } else {
    cambios.avisos.push("Sin rama base (BASE_REF u origin/develop): solo se revisó la estructura.");
  }

  const equipo = equipoDeRama(rama);
  console.log(
    `Migraciones en ${dir} · rama ${rama || "(desconocida)"}` +
      (equipo ? ` (equipo ${equipo.equipo}, prefijo ${equipo.prefijo}_)` : "") +
      ` · base ${base ?? "(ninguna)"}`,
  );
  const errores = [...estructura.errores, ...cambios.errores];
  for (const a of [...estructura.avisos, ...cambios.avisos]) console.log(`  aviso: ${a}`);
  for (const e of errores) console.error(`  ✗ ${e}`);
  console.log(errores.length ? `✗ ${errores.length} problema(s).` : "✓ Migraciones en orden.");
  return errores.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
