#!/usr/bin/env node
// Genera la migración de datos del catálogo nacional de claves de material de osteosíntesis
// (supabase/migrations/1021_material_catalogo_datos.sql) a partir de:
//   docs/referencias/catalogo-nacional/catalogo-ortopedia.csv  (548 claves, descripción oficial)
//   docs/referencias/catalogo-nacional/nombres-cortos.csv      (nombre corto, otros nombres…)
// Es determinista: mismo par de archivos, mismo SQL, byte por byte. Queda en el repo para las
// futuras ediciones del cuadro básico: se actualizan los CSV y se genera una migración NUEVA
// (una aplicada no se edita) con el mismo guion y otro nombre de salida.
//
// Uso:
//   node scripts/material/generar-catalogo.mjs              → escribe la migración 1021
//   node scripts/material/generar-catalogo.mjs --verificar  → falla si la del repo no coincide
//   node scripts/material/generar-catalogo.mjs --salida RUTA → escribe en otra ruta
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = fileURLToPath(new URL("../..", import.meta.url));
export const CARPETA_CSV = join(RAIZ, "docs/referencias/catalogo-nacional");
export const SALIDA = join(RAIZ, "supabase/migrations/1021_material_catalogo_datos.sql");

/** Edición del cuadro básico de la que salen los CSV (LEEME.md). */
export const EDICION = "2025-12-30";
const EDICION_TEXTO = "30 de diciembre de 2025";

/** Categorías de la pantalla, en el orden de la maqueta aprobada (material-configuracion.html). */
export const CATEGORIAS = [
  "Placas",
  "Tornillos y rondanas",
  "Clavos intramedulares",
  "Agujas, alambres y cable",
  "Fijadores externos",
  "Columna",
  "Prótesis de cadera",
  "Prótesis de rodilla",
  "Prótesis de hombro, codo y pie",
  "Prótesis tumoral",
  "Cirugía de pie",
  "Artroscopia",
  "Injerto y cemento",
  "Brocas, fresas y guías",
];

/** Sección del índice del cuadro básico → categoría de la pantalla (la misma de la maqueta). */
export function categoriaDeSeccion(seccion) {
  const s = seccion.trim();
  const exactas = {
    Placas: "Placas",
    Tornillos: "Tornillos y rondanas",
    Rondanas: "Tornillos y rondanas",
    "Clavos intramedulares": "Clavos intramedulares",
    Agujas: "Agujas, alambres y cable",
    Alambres: "Agujas, alambres y cable",
    Cable: "Agujas, alambres y cable",
    Clavos: "Agujas, alambres y cable",
    "Fijadores externos": "Fijadores externos",
    "Materiales para columna vertebral": "Columna",
    "Anillos de reforzamiento acetabular": "Prótesis de cadera",
    "Prótesis para miembro torácico": "Prótesis de hombro, codo y pie",
    "Sistema de prótesis de pie": "Prótesis de hombro, codo y pie",
    "Prótesis tumoral": "Prótesis tumoral",
    "Materiales para cirugía de pie": "Cirugía de pie",
    "Materiales para artroscopia": "Artroscopia",
    "Sustituto de hueso": "Injerto y cemento",
    Cementos: "Injerto y cemento",
    Brocas: "Brocas, fresas y guías",
    Fresas: "Brocas, fresas y guías",
    "Guías de fresado": "Brocas, fresas y guías",
    "Hojas para sierra": "Brocas, fresas y guías",
    Machuelos: "Brocas, fresas y guías",
  };
  if (exactas[s]) return exactas[s];
  if (/^Fijación (interna|posterior) para columna vertebral/.test(s)) return "Columna";
  if (/^Prótesis de cadera/.test(s)) return "Prótesis de cadera";
  if (/rodilla/i.test(s)) return "Prótesis de rodilla";
  throw new Error(`Sección sin categoría: «${s}»`);
}

/** CSV con comillas (RFC 4180): campos con comas, comillas dobladas y saltos de renglón. */
export function leerCsv(texto) {
  const filas = [];
  let fila = [];
  let campo = "";
  let entreComillas = false;
  const t = texto.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreComillas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else entreComillas = false;
      } else campo += c;
    } else if (c === '"') entreComillas = true;
    else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += c;
  }
  if (entreComillas) throw new Error("CSV con comillas sin cerrar");
  if (campo !== "" || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  const [encabezado, ...resto] = filas.filter((f) => !(f.length === 1 && f[0] === ""));
  return resto.map((f, n) => {
    if (f.length !== encabezado.length)
      throw new Error(`Renglón ${n + 2}: ${f.length} columnas, se esperaban ${encabezado.length}`);
    return Object.fromEntries(encabezado.map((col, i) => [col, f[i]]));
  });
}

const CLAVE = /^\d{3}\.\d{3}\.\d{4}$/;
const limpio = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const nulo = (s) => (limpio(s) === "" ? null : limpio(s));

/** Une los dos CSV en las filas de la tabla (en el orden del catálogo). */
export function filasDelCatalogo(catalogoCsv, nombresCsv) {
  const catalogo = leerCsv(catalogoCsv);
  const nombres = new Map();
  for (const n of leerCsv(nombresCsv)) {
    if (nombres.has(n.clave)) throw new Error(`Clave repetida en nombres-cortos: ${n.clave}`);
    nombres.set(n.clave, n);
  }
  const vistas = new Set();
  const cortos = new Set();
  const filas = catalogo.map((c) => {
    const clave = limpio(c.clave);
    if (!CLAVE.test(clave)) throw new Error(`Clave con forma inválida: «${clave}»`);
    if (vistas.has(clave)) throw new Error(`Clave repetida en el catálogo: ${clave}`);
    vistas.add(clave);
    const n = nombres.get(clave);
    if (!n) throw new Error(`Clave sin nombre corto: ${clave}`);
    const corto = limpio(n.nombre_corto);
    if (!corto || corto.length > 80) throw new Error(`Nombre corto inválido en ${clave}`);
    if (cortos.has(corto.toLowerCase())) throw new Error(`Nombre corto repetido: «${corto}»`);
    cortos.add(corto.toLowerCase());
    const seguro = limpio(n.seguro).toLowerCase();
    if (seguro !== "sí" && seguro !== "revisar")
      throw new Error(`Columna «seguro» desconocida en ${clave}: «${n.seguro}»`);
    const otros = [];
    for (const o of (n.otros_nombres ?? "").split("|").map(limpio)) {
      if (o && !otros.some((x) => x.toLowerCase() === o.toLowerCase())) otros.push(o);
    }
    const pagina = Number(c.pagina);
    if (!Number.isInteger(pagina) || pagina < 1) throw new Error(`Página inválida en ${clave}`);
    return {
      clave,
      seccion: limpio(c.seccion),
      categoria: categoriaDeSeccion(c.seccion),
      subgrupo: nulo(c.subgrupo),
      descripcion: limpio(c.descripcion),
      descripcion_completa: limpio(c.descripcion_completa),
      unidad_medida: nulo(c.unidad),
      pagina,
      nombre_corto: corto,
      otros_nombres: otros,
      region: nulo(n.region),
      tipo: nulo(n.tipo),
      tornilleria: nulo(n.tornilleria),
      por_revisar: seguro === "revisar",
      nota_extraccion: nulo(c.nota),
      nota_nombre: nulo(n.nota),
    };
  });
  for (const clave of nombres.keys())
    if (!vistas.has(clave))
      throw new Error(`Nombre corto de una clave fuera del catálogo: ${clave}`);
  return filas;
}

const lit = (v) =>
  v === null
    ? "null"
    : typeof v === "boolean"
      ? String(v)
      : typeof v === "number"
        ? String(v)
        : `'${v.replace(/'/g, "''")}'`;
const arreglo = (a) => (a.length ? `array[${a.map(lit).join(", ")}]` : "'{}'::text[]");

const COLUMNAS = [
  "clave",
  "seccion",
  "categoria",
  "subgrupo",
  "descripcion",
  "descripcion_completa",
  "unidad_medida",
  "pagina",
  "nombre_corto",
  "otros_nombres",
  "region",
  "tipo",
  "tornilleria",
  "por_revisar",
  "nota_extraccion",
  "nota_nombre",
  "edicion",
];

/** El texto completo de la migración 1021. */
export function generarMigracion(catalogoCsv, nombresCsv) {
  const filas = filasDelCatalogo(catalogoCsv, nombresCsv);
  const conteo = CATEGORIAS.map((c) => [c, filas.filter((f) => f.categoria === c).length]);
  const renglones = filas.map(
    (f) =>
      `  (${[
        lit(f.clave),
        lit(f.seccion),
        lit(f.categoria),
        lit(f.subgrupo),
        lit(f.descripcion),
        lit(f.descripcion_completa),
        lit(f.unidad_medida),
        lit(f.pagina),
        lit(f.nombre_corto),
        arreglo(f.otros_nombres),
        lit(f.region),
        lit(f.tipo),
        lit(f.tornilleria),
        lit(f.por_revisar),
        lit(f.nota_extraccion),
        lit(f.nota_nombre),
        `date '${EDICION}'`,
      ].join(", ")})`,
  );
  const actualizar = COLUMNAS.filter((c) => c !== "clave").map((c) => `      ${c} = excluded.${c}`);
  return [
    "-- 1021 · Material de osteosíntesis: datos del catálogo nacional de claves (etapa 1).",
    "-- Origen: docs/especificacion/material-de-osteosintesis.md §2 y §5; plan técnico",
    "-- docs/propuestas/material-plan-tecnico.md §3. ARCHIVO GENERADO por",
    "-- scripts/material/generar-catalogo.mjs a partir de docs/referencias/catalogo-nacional/",
    "-- (catalogo-ortopedia.csv y nombres-cortos.csv): no se edita a mano; su prueba (vitest) falla si",
    "-- no coincide con lo que genera el guion.",
    "--",
    `--  · ${filas.length} claves de trauma, ortopedia y columna del cuadro básico del IMSS, edición del`,
    `--    ${EDICION_TEXTO}. Datos públicos de referencia, iguales para todas las unidades y sin datos`,
    "--    de pacientes (mismo criterio que cat_diagnosticos, 0008).",
    "--  · nombre_corto, otros_nombres, region, tipo y tornilleria: la propuesta «de fábrica» para",
    "--    revisión del jefe de servicio; cada servicio pone los suyos en public.claves_material.",
    "--  · por_revisar = la columna «seguro» de nombres-cortos.csv vale «revisar».",
    "--  · Idempotente (upsert por clave): una edición nueva del catálogo es otra migración igual.",
    "--    Las claves que el IMSS excluya se marcan con excluida_en (nunca se borran).",
    "--",
    "-- Conteo por categoría:",
    ...conteo.map(([c, n]) => `--    ${c}: ${n}`),
    "--",
    "-- Varias unidades: tabla global de solo lectura; la capa de cada servicio vive en",
    "-- public.claves_material (1020).",
    `insert into public.claves_material_nacional (${COLUMNAS.join(", ")}) values`,
    renglones.join(",\n"),
    "on conflict (clave) do update",
    `  set ${actualizar.join(",\n").trimStart()};`,
    "",
  ].join("\n");
}

export function generarDesdeRepo() {
  return generarMigracion(
    readFileSync(join(CARPETA_CSV, "catalogo-ortopedia.csv"), "utf8"),
    readFileSync(join(CARPETA_CSV, "nombres-cortos.csv"), "utf8"),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const texto = generarDesdeRepo();
  if (args.includes("--verificar")) {
    const actual = readFileSync(SALIDA, "utf8");
    if (actual !== texto) {
      console.error(
        "La migración 1021 no coincide con los CSV: node scripts/material/generar-catalogo.mjs",
      );
      process.exit(1);
    }
    console.log("La migración 1021 coincide con los CSV.");
  } else {
    const i = args.indexOf("--salida");
    const destino = i >= 0 ? args[i + 1] : SALIDA;
    writeFileSync(destino, texto);
    console.log(`Escrito ${destino}`);
  }
}
