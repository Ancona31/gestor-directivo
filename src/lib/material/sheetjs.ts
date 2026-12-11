/**
 * Leer el Excel del contrato EN EL NAVEGADOR (docs/especificacion/material-de-osteosintesis.md
 * §4.1: «se lee en el navegador; no se guarda el archivo, solo sus renglones»). Usa SheetJS
 * Community Edition cargado desde su CDN oficial con versión fija y huella de integridad (el
 * paquete `xlsx` de npm quedó congelado en una versión vieja con fallas conocidas; la casa lo
 * publica solo en su CDN). El archivo nunca sale del navegador: se convierte aquí a tablas de
 * celdas (LibroLeido) y el lector puro (excel.ts) hace lo demás.
 */
import type { Celda, Combinada, HojaLeida, LibroLeido } from "./excel";

export const SHEETJS_VERSION = "0.20.3";
export const SHEETJS_URL = `https://cdn.sheetjs.com/xlsx-${SHEETJS_VERSION}/package/dist/xlsx.full.min.js`;
/** sha384 de ese archivo exacto: si el CDN sirviera otra cosa, el navegador no lo ejecuta. */
export const SHEETJS_INTEGRIDAD =
  "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";

export const ARCHIVO_MAX_BYTES = 15 * 1024 * 1024;
export const EXTENSIONES_EXCEL = [".xlsx", ".xlsm", ".xls"] as const;
const FILAS_MAX = 5000;
const COLUMNAS_MAX = 80;

interface CeldaSheetJS {
  v?: unknown;
}
interface RangoSheetJS {
  s: { r: number; c: number };
  e: { r: number; c: number };
}
export interface HojaSheetJS {
  [direccion: string]: unknown;
  "!ref"?: string;
  "!merges"?: RangoSheetJS[];
}
export interface LibroSheetJS {
  SheetNames: string[];
  Sheets: Record<string, HojaSheetJS | undefined>;
  Workbook?: { Sheets?: ({ Hidden?: number } | undefined)[] };
}
interface ModuloSheetJS {
  read: (datos: ArrayBuffer, opciones: Record<string, unknown>) => LibroSheetJS;
}

const columna = (l: string) => {
  let n = 0;
  for (const ch of l) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
const letra = (i: number) => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** «B3:M240» → fin del rango (desde 0). */
export function finDeRango(ref: string | undefined): { r: number; c: number } | null {
  const m = /^[A-Z]+\d+:([A-Z]+)(\d+)$/.exec(ref ?? "") ?? /^([A-Z]+)(\d+)$/.exec(ref ?? "");
  if (!m) return null;
  return { r: Number(m[2]) - 1, c: columna(m[1]) };
}

function valorDe(c: unknown): Celda {
  const v = (c as CeldaSheetJS | undefined)?.v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return null;
}

/** El libro de SheetJS → tablas de celdas desde A1, con sus combinadas y si la hoja está oculta. */
export function libroDeSheetJS(wb: LibroSheetJS): LibroLeido {
  const hojas: HojaLeida[] = wb.SheetNames.map((nombre, i) => {
    const ws = wb.Sheets[nombre];
    const oculta = (wb.Workbook?.Sheets?.[i]?.Hidden ?? 0) > 0;
    const fin = finDeRango(ws?.["!ref"]);
    const filas: Celda[][] = [];
    if (ws && fin) {
      const ultimaFila = Math.min(fin.r, FILAS_MAX - 1);
      const ultimaCol = Math.min(fin.c, COLUMNAS_MAX - 1);
      for (let r = 0; r <= ultimaFila; r++) {
        const fila: Celda[] = [];
        for (let c = 0; c <= ultimaCol; c++) fila.push(valorDe(ws[`${letra(c)}${r + 1}`]));
        while (fila.length && fila[fila.length - 1] === null) fila.pop();
        filas.push(fila);
      }
    }
    const combinadas: Combinada[] = (ws?.["!merges"] ?? []).map((m) => ({
      r0: m.s.r,
      c0: m.s.c,
      r1: m.e.r,
      c1: m.e.c,
    }));
    return { nombre, oculta, filas, combinadas };
  });
  return { hojas };
}

/** ¿Parece un Excel? (por su nombre; el contenido lo juzga SheetJS). */
export function esNombreDeExcel(nombre: string): boolean {
  const n = nombre.toLowerCase();
  return EXTENSIONES_EXCEL.some((e) => n.endsWith(e));
}

let cargando: Promise<ModuloSheetJS> | null = null;

/** Carga SheetJS una sola vez (solo cuando la jefatura elige un archivo). */
export function cargarSheetJS(): Promise<ModuloSheetJS> {
  const w = window as unknown as { XLSX?: ModuloSheetJS };
  if (w.XLSX) return Promise.resolve(w.XLSX);
  if (cargando) return cargando;
  cargando = new Promise<ModuloSheetJS>((resolver, rechazar) => {
    const s = document.createElement("script");
    s.src = SHEETJS_URL;
    s.integrity = SHEETJS_INTEGRIDAD;
    s.crossOrigin = "anonymous";
    s.async = true;
    s.onload = () => (w.XLSX ? resolver(w.XLSX) : rechazar(new Error("sin lector")));
    s.onerror = () => rechazar(new Error("no cargó"));
    document.head.appendChild(s);
  }).catch((e: unknown) => {
    cargando = null;
    throw e;
  });
  return cargando;
}

/** Lee el archivo elegido. Lanza un Error con mensaje llano si no se puede. */
export async function leerArchivoExcel(archivo: File): Promise<LibroLeido> {
  if (!esNombreDeExcel(archivo.name))
    throw new Error("Ese archivo no es un Excel (.xlsx, .xlsm o .xls).");
  if (archivo.size > ARCHIVO_MAX_BYTES) throw new Error("El archivo pasa de 15 MB.");
  let xlsx: ModuloSheetJS;
  try {
    xlsx = await cargarSheetJS();
  } catch {
    throw new Error(
      "No se pudo cargar el lector de Excel. Revisa la conexión y vuelve a intentar.",
    );
  }
  try {
    const datos = await archivo.arrayBuffer();
    return libroDeSheetJS(
      xlsx.read(datos, { type: "array", cellFormula: false, cellHTML: false, cellStyles: false }),
    );
  } catch {
    throw new Error("No se pudo leer ese Excel. ¿Está dañado o protegido con contraseña?");
  }
}
