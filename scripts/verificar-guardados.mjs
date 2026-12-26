#!/usr/bin/env node
// Verificador de guardados (docs/propuestas/fase-1-guardados.md §3). Un guardado nuevo no puede borrar
// sin aviso lo que otra persona acaba de poner. Lo que ya existía está congelado en
// scripts/guardados-permitidos.json, que solo puede bajar.
//
//  Sin --bd (rápido, en `npm run verificar`):
//   a) Escrituras directas a tablas (.insert, .update, .upsert) en src/: van en una función de la base.
//   b) `as Visto`: lo visto al abrir solo lo hacen congelar() y useVisto, para no mandar por error lo que
//      se refrescó solo.
//   c) La lista no crece respecto a la rama base.
//  Con --bd (contra una base ya migrada; lo corre supabase/tests/1309_guardados_revisados.sh):
//   d) Toda función app.fn_* que la app puede ejecutar y escribe tablas llama en su cuerpo a la regla
//      (app.revisar_guardado, app.lista_protegida o app.lista_por_confirmar) o dice en su comentario por
//      qué no la necesita:  comment on function app.fn_x(…) is 'guardado: solo agrega un renglón nuevo';
//   e) La que ya cumple sale de la lista en el mismo PR.
//
// Uso: node scripts/verificar-guardados.mjs [--raiz DIR] [--bd] [--listar]
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { baseDeComparacion, git } from "./lib/git.mjs";
import { sinComentarios } from "./verificar-capas.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const LISTA = "scripts/guardados-permitidos.json";

/** {funciones: {modulo: [nombre]}, directas: {archivo: apariciones}} */
export const PERMITIDOS = JSON.parse(readFileSync(join(AQUI, "guardados-permitidos.json"), "utf8"));

const HACE_LO_VISTO = new Set(["src/lib/dominio/guardado.ts"]);
const EXTENSIONES = /\.(ts|tsx)$/;
const ES_PRUEBA = /\.test\.[a-z]+$/;

function* archivos(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.test(e.name) && !ES_PRUEBA.test(e.name)) yield ruta;
  }
}

// La escritura cuelga de un .from(…) de Supabase: `.update(` a secas también es de los hashes.
const DIRECTA = /\.from\(\s*[^()]*\)\s*\.(insert|update|upsert|delete)\(/g;

export function contarDirectas(texto) {
  return [...sinComentarios(texto).matchAll(DIRECTA)].length;
}

export function inventaLoVisto(texto) {
  return /\bas\s+(unknown\s+as\s+)?Visto\b/.test(sinComentarios(texto));
}

export function revisarFuentes(raiz, permitidos = PERMITIDOS) {
  const hallazgos = [];
  const avisos = [];
  const directas = {};
  for (const ruta of archivos(join(raiz, "src"))) {
    const archivo = relative(raiz, ruta).split(sep).join("/");
    const texto = readFileSync(ruta, "utf8");
    const n = contarDirectas(texto);
    if (n) directas[archivo] = n;
    const tope = permitidos.directas[archivo] ?? 0;
    if (n > tope)
      hallazgos.push(
        `${archivo}: escribe directo en una tabla ${n} veces (permitidas: ${tope}); guárdalo con una función ` +
          `de la base que use la regla`,
      );
    if (inventaLoVisto(texto) && !HACE_LO_VISTO.has(archivo))
      hallazgos.push(`${archivo}: «as Visto»; lo visto se congela con useVisto o congelar()`);
  }
  for (const [archivo, tope] of Object.entries(permitidos.directas)) {
    const n = directas[archivo] ?? 0;
    if (n < tope) avisos.push(`${archivo}: bajó a ${n} (lista: ${tope}); baja el número`);
  }
  return { hallazgos, avisos, directas };
}

/** Lo que la lista tiene y la de la rama base no. */
export function crecio(antes, ahora) {
  const nombres = (l) => new Set(Object.values(l.funciones).flat());
  const viejas = nombres(antes);
  return [
    ...[...nombres(ahora)].filter((f) => !viejas.has(f)),
    ...Object.entries(ahora.directas)
      .filter(([a, n]) => n > (antes.directas[a] ?? 0))
      .map(([a]) => a),
  ];
}

const ESCRIBE =
  /\b(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public|privado)\./i;
const REGLA = /\bapp\.(revisar_guardado|lista_protegida|lista_por_confirmar)\s*\(/;
const RAZON = /\bguardado:\s*\S.{9,}/;
const LLAMADA = /\bapp\.([a-z_0-9]+)\s*\(/g;
const sinComentariosSql = (t) => t.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * funciones: [{nombre, cuerpo, concedida, comentario}] de todo el esquema app. Escribe la que lo hace por sí misma o
 * por otra función de app que llama. Devuelve, de las app.fn_* concedidas que escriben, las que cumplen y las que no.
 */
export function clasificar(funciones) {
  const cuerpos = new Map();
  for (const f of funciones)
    cuerpos.set(f.nombre, `${cuerpos.get(f.nombre) ?? ""}\n${sinComentariosSql(f.cuerpo)}`);
  const memoria = new Map();
  const escribe = (nombre, camino = new Set()) => {
    if (memoria.has(nombre)) return memoria.get(nombre);
    const cuerpo = cuerpos.get(nombre);
    if (cuerpo === undefined || camino.has(nombre)) return false;
    camino.add(nombre);
    const r =
      ESCRIBE.test(cuerpo) || [...cuerpo.matchAll(LLAMADA)].some((m) => escribe(m[1], camino));
    // Un «no» a medio ciclo no es definitivo: solo se recuerda el «sí» y el de quien empezó.
    if (r || camino.size === 1) memoria.set(nombre, r);
    return r;
  };
  const cumplen = new Set();
  const faltan = new Set();
  for (const f of funciones) {
    if (!f.concedida || !f.nombre.startsWith("fn_") || !escribe(f.nombre)) continue;
    const bien = REGLA.test(sinComentariosSql(f.cuerpo)) || RAZON.test(f.comentario ?? "");
    (bien ? cumplen : faltan).add(f.nombre);
  }
  // Con dos versiones del mismo nombre, falta mientras una no cumpla.
  for (const n of faltan) cumplen.delete(n);
  return { cumplen, faltan };
}

export function revisarFunciones(funciones, permitidos = PERMITIDOS) {
  const { faltan } = clasificar(funciones);
  const enLista = new Set(Object.values(permitidos.funciones).flat());
  return {
    faltan,
    hallazgos: [
      ...[...faltan]
        .filter((f) => !enLista.has(f))
        .map(
          (f) =>
            `app.${f}: guarda sin revisar si otra persona cambió el dato. Usa app.revisar_guardado o escribe en su ` +
            `comentario «guardado: <por qué no choca>»`,
        ),
      ...[...enLista]
        .filter((f) => !faltan.has(f))
        .map((f) => `app.${f}: ya cumple o ya no existe; quítala de ${LISTA}`),
    ],
  };
}

function funcionesDeLaBase() {
  const sql = `select coalesce(json_agg(json_build_object('nombre', p.proname, 'cuerpo', p.prosrc,
      'concedida', has_function_privilege('authenticated', p.oid, 'execute'),
      'comentario', obj_description(p.oid, 'pg_proc'))), '[]')
    from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prokind = 'f'`;
  const bd = process.env.BD_LOCAL ?? process.env.PGDATABASE ?? "gestor_local";
  return JSON.parse(
    execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", bd, "-c", sql], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
      env: { PGHOST: "localhost", PGUSER: "postgres", PGPASSWORD: "postgres", ...process.env },
    }),
  );
}

function listaDeLaBase(raiz) {
  const ref = baseDeComparacion(raiz);
  if (!ref) return null;
  try {
    return JSON.parse(git(["show", `${ref}:${LISTA}`], raiz));
  } catch {
    return null; // La rama base todavía no la tiene.
  }
}

function principal() {
  const i = process.argv.indexOf("--raiz");
  const raiz = resolve(i > 0 ? process.argv[i + 1] : ".");
  const conBase = process.argv.includes("--bd");
  if (process.argv.includes("--listar")) {
    console.log(JSON.stringify(revisarFuentes(raiz).directas, null, 2));
    if (conBase) console.log([...clasificar(funcionesDeLaBase()).faltan].sort().join("\n"));
    return 0;
  }
  let hallazgos;
  let avisos = [];
  if (conBase) {
    console.log("Guardados: revisando las funciones de la base");
    const r = revisarFunciones(funcionesDeLaBase());
    hallazgos = r.hallazgos;
    const cuenta = Object.entries(PERMITIDOS.funciones).map(([m, l]) => `${m} ${l.length}`);
    avisos = [`Por revisar: ${cuenta.join(" · ")}`];
  } else {
    console.log(`Guardados: revisando src/ en ${raiz}`);
    ({ hallazgos, avisos } = revisarFuentes(raiz));
    const antes = listaDeLaBase(raiz);
    if (antes)
      hallazgos.push(
        ...crecio(antes, PERMITIDOS).map((x) => `${x}: se agregó a ${LISTA}, que solo puede bajar`),
      );
  }
  for (const a of avisos) console.log(`  · ${a}`);
  for (const h of hallazgos) console.error(`  ✗ ${h}`);
  if (hallazgos.length) {
    console.error(
      `✗ ${hallazgos.length} hallazgo(s). Cómo usar la regla: docs/estado/modulos/base.md`,
    );
    return 1;
  }
  console.log("✓ Ningún guardado nuevo sin la regla.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
