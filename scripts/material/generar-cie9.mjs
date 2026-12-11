#!/usr/bin/env node
// Genera la migración de datos de los prefijos CIE-9 de los sistemas sugeridos
// (supabase/migrations/1033_material_sistemas_cie9.sql) a partir de:
//   docs/referencias/catalogo-nacional/sistemas-cie9.csv       (sistema, cie9_prefijos, nota, revisar)
//   docs/referencias/catalogo-nacional/sistemas-sugeridos.csv  (para comprobar los 140 nombres)
// Es determinista: mismos archivos, mismo SQL, byte por byte. La migración define
// app.cie9_de_fabrica(sistema) con los datos dentro, los pone en los servicios que ya existen
// (app.sembrar_cie9_material) y a cada sistema sugerido que nace después (disparador). Una revisión futura del CSV va en una
// migración NUEVA (una aplicada no se edita) con este guion y otra salida.
//
// Uso:
//   node scripts/material/generar-cie9.mjs              → escribe la migración 1033
//   node scripts/material/generar-cie9.mjs --verificar  → falla si la del repo no coincide
//   node scripts/material/generar-cie9.mjs --salida RUTA → escribe en otra ruta
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARPETA_CSV, leerCsv, RAIZ } from "./generar-catalogo.mjs";

export const SALIDA = join(RAIZ, "supabase/migrations/1033_material_sistemas_cie9.sql");

/** Como app.prefijos_cie9_validos (1030): «NN», «NN.N» o «NN.NN»; aquí, al menos «NN.N». */
export const PREFIJO = /^\d{2}\.\d{1,2}$/;
export const PREFIJOS_MAX = 20;

const limpio = (s) => (s ?? "").replace(/\s+/g, " ").trim();

/** Las filas del CSV de CIE-9, validadas contra los nombres de los sistemas sugeridos. */
export function cie9DeCsv(cie9Csv, sistemasCsv) {
  const nombres = [...new Set(leerCsv(sistemasCsv).map((f) => limpio(f.sistema)))];
  const vistos = new Set();
  const filas = [];
  for (const [n, f] of leerCsv(cie9Csv).entries()) {
    const donde = `Renglón ${n + 2}`;
    const sistema = limpio(f.sistema);
    if (!nombres.includes(sistema)) throw new Error(`${donde}: sistema desconocido «${sistema}»`);
    if (vistos.has(sistema)) throw new Error(`${donde}: sistema repetido «${sistema}»`);
    vistos.add(sistema);
    const prefijos = limpio(f.cie9_prefijos)
      .split("|")
      .map((p) => p.trim());
    if (prefijos.length === 0 || prefijos.length > PREFIJOS_MAX)
      throw new Error(`${donde}: de 1 a ${PREFIJOS_MAX} prefijos`);
    for (const p of prefijos)
      if (!PREFIJO.test(p)) throw new Error(`${donde}: prefijo con forma inválida «${p}»`);
    if (new Set(prefijos).size !== prefijos.length)
      throw new Error(`${donde}: prefijo repetido en «${sistema}»`);
    const revisar = limpio(f.revisar).toLowerCase();
    if (!["sí", "si", "no"].includes(revisar))
      throw new Error(`${donde}: «revisar» debe ser sí o no, llegó «${f.revisar}»`);
    const nota = limpio(f.nota);
    if (!nota || nota.length > 200) throw new Error(`${donde}: nota vacía o de más de 200 letras`);
    filas.push({ sistema, prefijos, nota, revisar: revisar !== "no" });
  }
  const faltan = nombres.filter((s) => !vistos.has(s));
  if (faltan.length) throw new Error(`Faltan sistemas en el CSV de CIE-9: ${faltan.join(", ")}`);
  // En el orden de sistemas-sugeridos.csv.
  return nombres.map((s) => filas.find((f) => f.sistema === s));
}

const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;

/** El texto completo de la migración 1033. */
export function generarMigracion(cie9Csv, sistemasCsv) {
  const filas = cie9DeCsv(cie9Csv, sistemasCsv);
  const revisar = filas.filter((f) => f.revisar).length;
  const valores = filas.map(
    (f) => `      (${lit(f.sistema)}, ${lit(`{${f.prefijos.join(",")}}`)}::text[])`,
  );
  return [
    "-- 1033 · Material de osteosíntesis: operaciones (prefijos CIE-9) de los sistemas sugeridos.",
    "-- Origen: el jefe de servicio pidió «activas y luego corriges» (12-dic): los prefijos se siembran ya",
    "-- y la jefatura los corrige en el editor del sistema. Plan técnico",
    "-- docs/propuestas/material-plan-tecnico.md §10. ARCHIVO GENERADO por",
    "-- scripts/material/generar-cie9.mjs a partir de docs/referencias/catalogo-nacional/sistemas-cie9.csv:",
    "-- no se edita a mano; su prueba (vitest) falla si no coincide con lo que genera el guion.",
    "--",
    `--  · ${filas.length} sistemas sugeridos con sus prefijos CIE-9-MC de procedimientos (${revisar} marcados`,
    "--    «revisar» en el CSV: la nota dice por qué). Quirófano los usa para sugerir el sistema según la",
    "--    operación programada; no hay llave a ningún catálogo.",
    "--",
    "-- app.cie9_de_fabrica(p_sistema text) → text[]: los prefijos de un sistema de fábrica (por su",
    "-- nombre de fábrica, de_fabrica); nulo si no es de fábrica. INTERNA (sin grants).",
    "-- app.sembrar_cie9_material(p_servicio uuid) → integer (sistemas que recibieron prefijos). INTERNA:",
    "-- sin grants; la llama esta migración con cada servicio que ya existe (nunca del cliente). Solo",
    "-- toca sistemas de origen «sugerido» de ese servicio, localizados por de_fabrica, y SOLO si sus",
    "-- prefijos están vacíos: lo que la jefatura ya puso no se pisa. Idempotente.",
    "-- Servicio nuevo: el disparador cie9_de_fabrica (BEFORE INSERT en sistemas_material) pone los",
    "-- prefijos a cada sistema sugerido que la siembra de 1031 crea, si llega sin ellos: nace con su",
    "-- versión 1 y respeta el interruptor de pruebas locales de 1031 (sin siembra, no hay filas).",
    "--",
    "-- Varias unidades: servicio por servicio; los que ya existen, uno por uno; los nuevos, fila por",
    "-- fila con el servicio de la fila.",
    "create or replace function app.cie9_de_fabrica(p_sistema text) returns text[]",
    "language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$",
    "  select d.prefijos",
    "    from (values",
    valores.join(",\n"),
    "    ) d (sistema, prefijos)",
    "   where d.sistema = p_sistema",
    "$$;",
    "revoke all on function app.cie9_de_fabrica(text) from public, anon, authenticated, service_role;",
    "",
    "create or replace function app.sembrar_cie9_material(p_servicio uuid) returns integer",
    "language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$",
    "declare",
    "  v_unidad uuid;",
    "  v_puestos integer;",
    "begin",
    "  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio;",
    "  if v_unidad is null then",
    "    raise exception 'Servicio desconocido' using errcode = '22023';",
    "  end if;",
    "  update public.sistemas_material s",
    "     set cie9_prefijos = app.cie9_de_fabrica(s.de_fabrica)",
    "   where s.servicio_id = p_servicio and s.unidad_id = v_unidad",
    "     and s.origen = 'sugerido' and app.cie9_de_fabrica(s.de_fabrica) is not null",
    "     and cardinality(s.cie9_prefijos) = 0;",
    "  get diagnostics v_puestos = row_count;",
    "  return v_puestos;",
    "end $$;",
    "revoke all on function app.sembrar_cie9_material(uuid) from public, anon, authenticated, service_role;",
    "",
    "-- Los servicios que ya existen, uno por uno.",
    "do $$",
    "declare",
    "  s uuid;",
    "begin",
    "  for s in select id from public.servicios order by creado_en, id loop",
    "    perform app.sembrar_cie9_material(s);",
    "  end loop;",
    "end $$;",
    "",
    "-- Servicio nuevo: cada sistema sugerido nace con sus prefijos.",
    "create or replace function app.cie9_de_sistema_sugerido() returns trigger",
    "language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$",
    "begin",
    "  if new.origen = 'sugerido' and cardinality(new.cie9_prefijos) = 0 then",
    "    new.cie9_prefijos := coalesce(app.cie9_de_fabrica(new.de_fabrica), '{}');",
    "  end if;",
    "  return new;",
    "end $$;",
    "revoke all on function app.cie9_de_sistema_sugerido() from public, anon, authenticated, service_role;",
    "create trigger cie9_de_fabrica",
    "  before insert on public.sistemas_material",
    "  for each row execute function app.cie9_de_sistema_sugerido();",
    "",
  ].join("\n");
}

export function generarDesdeRepo() {
  const leer = (n) => readFileSync(join(CARPETA_CSV, n), "utf8");
  return generarMigracion(leer("sistemas-cie9.csv"), leer("sistemas-sugeridos.csv"));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const texto = generarDesdeRepo();
  if (args.includes("--verificar")) {
    if (readFileSync(SALIDA, "utf8") !== texto) {
      console.error(
        "La migración 1033 no coincide con el CSV: node scripts/material/generar-cie9.mjs",
      );
      process.exit(1);
    }
    console.log("La migración 1033 coincide con el CSV.");
  } else {
    const i = args.indexOf("--salida");
    const destino = i >= 0 ? args[i + 1] : SALIDA;
    writeFileSync(destino, texto);
    console.log(`Escrito ${destino}`);
  }
}
