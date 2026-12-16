/**
 * SOLO para pruebas: lee el catálogo CIE-9-MC tal como lo carga la migración 0883 (el archivo de
 * la DGIS, generado por scripts/cie/generar-migracion.py). Así las pruebas del filtro quirúrgico
 * y del diccionario del cirujano se comprueban contra el catálogo real, sin base de datos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FilaCie9 } from "./procedimientos-quirurgicos";

export function catalogoCie9DeLaMigracion(): Map<string, FilaCie9> {
  const sql = readFileSync(
    join(process.cwd(), "supabase", "migrations", "0883_cie9_completo.sql"),
    "utf8",
  );
  const filas = new Map<string, FilaCie9>();
  const re = /\('([0-9A-Z.]+)', '((?:[^']|'')*)', (null|'[QDT]'), (?:null|'[^']*')\)/g;
  for (const m of sql.matchAll(re)) {
    const tipo = m[3] === "null" ? null : m[3]!.slice(1, 2);
    filas.set(m[1]!, {
      codigo: m[1]!,
      descripcion: m[2]!.replaceAll("''", "'"),
      tipo,
      // Como la migración: válido = procedimiento de cuatro posiciones con tipo.
      valido: tipo !== null,
    });
  }
  return filas;
}
