#!/usr/bin/env node
// Verificador de capas (docs/auditoria-arquitectura.md §6, punto 1). La lógica de negocio vive en
// src/lib en funciones que reciben el `cliente`, para que otro proceso (un servidor MCP) pueda
// usarla sin copiarla. Tres reglas, cada una con su lista congelada que solo puede bajar:
//
//  a) Pantallas sin base: en src/app/** y src/componentes/** no hay `.rpc(`, `.from(` ni `.storage`
//     de Supabase. La consulta va en src/lib/datos (o src/lib/servidor) y la pantalla la llama.
//  b) src/lib no depende de las pantallas: ningún import de src/app/** ni de src/componentes/**.
//  c) src/lib no depende de Next: ningún import de `next/*`. Una función de negocio recibe el
//     `cliente` como primer parámetro; quien lo crea con cookies es la acción o la página.
//
// Un archivo nuevo con una de estas cosas, o uno de la lista con más apariciones, falla. Si bajan,
// el verificador avisa para bajar el número aquí y que no vuelvan a subir. Las pruebas
// (*.test.ts, *.test.tsx) y las líneas de comentario no cuentan.
//
// Uso: node scripts/verificar-capas.mjs [--raiz DIR] [--listar]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Listas congeladas el 2026-12-17: {regla: {archivo: apariciones}}. Solo pueden bajar. */
export const PERMITIDOS = JSON.parse(readFileSync(join(AQUI, "capas-permitidas.json"), "utf8"));

export const REGLAS = {
  base: {
    titulo: "acceso a la base desde una pantalla",
    remedio: "pasa la consulta a src/lib/datos (función que recibe `cliente`) y llámala desde aquí",
  },
  pantallas: {
    titulo: "src/lib importa de src/app o src/componentes",
    remedio: "mueve a src/lib lo que se comparte; las pantallas importan de lib, no al revés",
  },
  next: {
    titulo: "src/lib importa de next/*",
    remedio:
      "la función de negocio recibe `cliente` y no conoce Next; cookies, redirect y refresh van en la acción o la página",
  },
};

const EXTENSIONES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const ES_PRUEBA = /\.test\.[a-z]+$/;
const SALTAR = new Set(["node_modules", ".next", ".claude", "dist", "build", "coverage"]);

const normalizar = (ruta) => ruta.split(sep).join("/");

/** Quita las líneas que son solo comentario (`//`, `/*`, `*`), conservando la numeración. */
export function sinComentarios(texto) {
  return texto
    .split("\n")
    .map((l) => (/^\s*(\/\/|\/\*|\*)/.test(l) ? "" : l))
    .join("\n");
}

// `.from(` con receptor en mayúscula (Array.from, Buffer.from) no es Supabase.
const ACCESOS_BASE = [/\.rpc\(/g, /(?<![A-Z][A-Za-z0-9_]*)\.from\(/g, /\.storage\b/g];

/** Número de accesos a la base (`.rpc(`, `.from(`, `.storage`) en un texto. */
export function contarBase(texto) {
  const limpio = sinComentarios(texto);
  return ACCESOS_BASE.reduce((n, re) => n + [...limpio.matchAll(re)].length, 0);
}

const IMPORTS = [
  /\bfrom\s*["']([^"']+)["']/g,
  /\bimport\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']/g,
  /\brequire\s*\(\s*["']([^"']+)["']/g,
];

/** Módulos que importa un texto (import, export … from, import() y require). */
export function importaciones(texto) {
  const limpio = sinComentarios(texto);
  return IMPORTS.flatMap((re) => [...limpio.matchAll(re)].map((m) => m[1]));
}

/** Ruta dentro del repo («src/…») a la que apunta un import, o null si es un paquete. */
export function destinoDe(archivo, modulo) {
  if (modulo.startsWith("@/")) return `src/${modulo.slice(2)}`;
  if (modulo.startsWith(".")) return posix.normalize(posix.join(posix.dirname(archivo), modulo));
  return null;
}

/** Imports de `archivo` (de src/lib) que apuntan a src/app o src/componentes. */
export function contarPantallas(archivo, texto) {
  return importaciones(texto).filter((m) => {
    const destino = destinoDe(archivo, m);
    return destino !== null && /^src\/(app|componentes)(\/|$)/.test(destino);
  }).length;
}

/** Imports de `next` o `next/*` en un texto. */
export function contarNext(texto) {
  return importaciones(texto).filter((m) => m === "next" || m.startsWith("next/")).length;
}

function* archivos(dir) {
  if (!existsSync(dir)) return;
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (SALTAR.has(entrada.name)) continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.test(entrada.name) && !ES_PRUEBA.test(entrada.name)) yield ruta;
  }
}

/** Lo que hay hoy en DIR/src: {base, pantallas, next}, cada uno {archivo: apariciones}. */
export function medir(raiz) {
  const hoy = { base: {}, pantallas: {}, next: {} };
  const anotar = (regla, archivo, n) => {
    if (n > 0) hoy[regla][archivo] = n;
  };
  for (const zona of ["app", "componentes"]) {
    for (const ruta of archivos(join(raiz, "src", zona))) {
      anotar("base", normalizar(relative(raiz, ruta)), contarBase(readFileSync(ruta, "utf8")));
    }
  }
  for (const ruta of archivos(join(raiz, "src", "lib"))) {
    const archivo = normalizar(relative(raiz, ruta));
    const texto = readFileSync(ruta, "utf8");
    anotar("pantallas", archivo, contarPantallas(archivo, texto));
    anotar("next", archivo, contarNext(texto));
  }
  return hoy;
}

/** Compara lo medido con las listas. Devuelve {hallazgos: [{archivo, motivo}], avisos: [texto]}. */
export function revisarRaiz(raiz, { permitidos = PERMITIDOS } = {}) {
  const hallazgos = [];
  const avisos = [];
  const hoy = medir(raiz);
  for (const [regla, { titulo, remedio }] of Object.entries(REGLAS)) {
    const lista = permitidos[regla] ?? {};
    for (const [archivo, n] of Object.entries(hoy[regla])) {
      const tope = lista[archivo] ?? 0;
      if (n > tope) {
        hallazgos.push({
          archivo,
          motivo: `${titulo}: ${n} (permitidas: ${tope}); ${remedio}`,
        });
      } else if (n < tope) {
        avisos.push(`${archivo}: «${regla}» bajó a ${n} (lista: ${tope}); baja el número.`);
      }
    }
    for (const archivo of Object.keys(lista)) {
      if (!(archivo in hoy[regla])) {
        avisos.push(`${archivo}: ya no falta a «${regla}»; quítalo de la lista.`);
      }
    }
  }
  return { hallazgos, avisos };
}

function principal() {
  const i = process.argv.indexOf("--raiz");
  const raiz = resolve(i > 0 ? process.argv[i + 1] : ".");
  if (process.argv.includes("--listar")) {
    const hoy = medir(raiz);
    const ordenado = Object.fromEntries(
      Object.entries(hoy).map(([regla, lista]) => [
        regla,
        Object.fromEntries(Object.entries(lista).sort(([a], [b]) => (a < b ? -1 : 1))),
      ]),
    );
    console.log(JSON.stringify(ordenado, null, 2));
    return 0;
  }
  console.log(`Capas: revisando src/app, src/componentes y src/lib en ${raiz}`);
  const { hallazgos, avisos } = revisarRaiz(raiz);
  for (const a of avisos) console.log(`  · ${a}`);
  for (const h of hallazgos) console.error(`  ✗ ${h.archivo} — ${h.motivo}`);
  if (hallazgos.length) {
    console.error(
      `✗ ${hallazgos.length} hallazgo(s). Regla de capas: docs/auditoria-arquitectura.md §6; ` +
        `lista en scripts/capas-permitidas.json (solo puede bajar).`,
    );
    return 1;
  }
  console.log(
    "✓ Pantallas sin consultas nuevas y src/lib sin dependencias nuevas de pantallas ni de Next.",
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
