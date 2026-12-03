/**
 * Opciones del censo impreso (entrevista del 2 dic, puntos 34–37): todas son preajustes de listas
 * cerradas, sin valores libres. El servidor normaliza lo que llega con estas mismas funciones; nada
 * de aquí elige servicio, unidad ni pacientes.
 *
 *  - estilo, color y tamaño: los fija el jefe para el servicio («como la jefatura») y cada quien
 *    puede cambiarlos; la app recuerda la última elección por persona y servicio (0360);
 *  - columnas: «Como en pantalla» (la pestaña abierta, su orden, sin apagadas ni colapsadas) o un
 *    preajuste solo para ese papel;
 *  - filtros: aplicar o no los de la pantalla (si no hay, el control no aparece).
 */
import { COLUMNAS_CENSO_FABRICA, type ColumnaCenso } from "@/lib/pdf/plantillas/censo-datos";
import type { EstiloCenso, TamanoLetraCenso } from "@/lib/pdf/plantillas/censo-estilos";
import type { PestanaCenso } from "./vista";

export type { EstiloCenso, TamanoLetraCenso };
export type ColorImpreso = "color" | "grises";
export type ColumnasImpreso = "pantalla" | "menos" | "fabrica" | "mas";
/**
 * Papel en que se genera el PDF (j1, 3 dic): el navegador NO toma el tamaño del PDF para su diálogo
 * (usa el de la impresora o el último elegido), y si el diálogo dice A4 con carta en la bandeja la
 * hoja sale corrida y cortada. Se genera en el papel de la impresora: carta de fábrica.
 */
export type PapelImpreso = "carta" | "a4" | "oficio";

/** Lo que fija la jefatura y recuerda cada persona. */
export interface EstiloImpreso {
  estilo: EstiloCenso;
  color: ColorImpreso;
  tamano: TamanoLetraCenso;
  papel: PapelImpreso;
}

/**
 * Filas (decisión del 3 dic, punto 3): «pantalla» = una sola lista en el orden exacto de la
 * pantalla, numerada de corrido; «grupos» = graves, en piso, en cama de otro servicio, en espera de
 * cama y fuera de la unidad. No lo fija la jefatura: depende de la pestaña (en «Mi vista» abre en
 * «pantalla»; en la oficial, en «grupos») y se recuerda lo último de cada persona en cada pestaña.
 */
export type FilasImpreso = "pantalla" | "grupos";
export type FilasPorPestana = Partial<Record<PestanaCenso, FilasImpreso>>;

/** Todo lo que se elige en el modal de impresión. */
export interface OpcionesImpreso extends EstiloImpreso {
  columnas: ColumnasImpreso;
  /** Aplicar los filtros de la pantalla. */
  filtros: boolean;
  /** Sin valor: el de la pestaña (`filasDePestana`). */
  filas?: FilasImpreso;
  /** Anexo «Recomendaciones de listos y programados» al final (de fábrica: sí). */
  anexoRecomendaciones: boolean;
}

export const ESTILOS: readonly EstiloCenso[] = ["banda", "barra", "tinta"];
export const COLORES: readonly ColorImpreso[] = ["color", "grises"];
export const TAMANOS: readonly TamanoLetraCenso[] = ["compacto", "normal", "grande"];
export const PAPELES: readonly PapelImpreso[] = ["carta", "a4", "oficio"];
export const FILAS: readonly FilasImpreso[] = ["pantalla", "grupos"];
export const ETIQUETA_FILAS: Record<FilasImpreso, string> = {
  pantalla: "Como en pantalla",
  grupos: "Por grupos",
};

/** Con qué abre «Filas»: lo último de la persona en esa pestaña o, si no hay, el de la pestaña. */
export function filasDePestana(pestana: PestanaCenso, guardadas?: FilasPorPestana | null) {
  return guardadas?.[pestana] ?? (pestana === "mi_vista" ? "pantalla" : "grupos");
}

/** Lo guardado de «Filas» desde cualquier cosa: solo pestañas y valores conocidos. */
export function normalizarFilasPorPestana(entrada: unknown): FilasPorPestana | null {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return null;
  const e = entrada as Record<string, unknown>;
  const r: FilasPorPestana = {};
  for (const p of ["oficial", "mi_vista"] as const)
    if (typeof e[p] === "string" && (FILAS as readonly string[]).includes(e[p] as string))
      r[p] = e[p] as FilasImpreso;
  return Object.keys(r).length ? r : null;
}
export const PREAJUSTES_COLUMNAS: readonly ColumnasImpreso[] = [
  "pantalla",
  "menos",
  "fabrica",
  "mas",
];

/**
 * De fábrica (mientras el jefe no elija): B · Barra al margen (la recomendada en la propuesta), a
 * color pensado para leerse también en blanco y negro, y el tamaño de siempre.
 */
export const ESTILO_IMPRESO_FABRICA: EstiloImpreso = {
  estilo: "barra",
  color: "color",
  tamano: "compacto",
  papel: "carta",
};

export const ETIQUETA_ESTILO: Record<EstiloCenso, string> = {
  banda: "Banda",
  barra: "Barra",
  tinta: "Tinta",
};
export const DESCRIPCION_ESTILO: Record<EstiloCenso, string> = {
  banda: "Encabezado en bloque de color; el estado pinta la fila.",
  barra: "Hoja blanca; una barra de color junto a la cama.",
  tinta: "Todo en negro; pensado para blanco y negro.",
};
export const ETIQUETA_COLOR: Record<ColorImpreso, string> = {
  color: "Color",
  grises: "Escala de grises",
};
export const ETIQUETA_TAMANO: Record<TamanoLetraCenso, string> = {
  compacto: "Compacto",
  normal: "Normal",
  grande: "Grande",
};
export const ETIQUETA_PAPEL: Record<PapelImpreso, string> = {
  carta: "Carta",
  a4: "A4",
  oficio: "Oficio",
};
/** Cómo lo nombra el diálogo de impresión del navegador (Chrome, Edge, Brave en español). */
export const PAPEL_EN_EL_DIALOGO: Record<PapelImpreso, string> = {
  carta: "Carta",
  a4: "A4",
  oficio: "Legal",
};
export const MEDIDA_PAPEL: Record<PapelImpreso, string> = {
  carta: "21.6 × 27.9 cm",
  a4: "21 × 29.7 cm",
  oficio: "21.6 × 35.6 cm",
};

export const ETIQUETA_COLUMNAS: Record<ColumnasImpreso, string> = {
  pantalla: "Como en pantalla",
  menos: "Menos",
  fabrica: "De fábrica",
  mas: "Más",
};

/**
 * Preajustes de columnas (los de la maqueta, en el orden de fábrica de 0350: primero lo que dice
 * qué falta). Solo cambian ese papel, no la vista.
 */
export const COLUMNAS_PREAJUSTE: Record<
  Exclude<ColumnasImpreso, "pantalla">,
  readonly ColumnaCenso[]
> = {
  // 8: lo indispensable para pasar visita.
  menos: [
    "cama",
    "nombre",
    "diagnostico",
    "estado",
    "pendientes",
    "edadGenero",
    "diasEstancia",
    "laboratorios",
  ],
  // 14: las de fábrica del servicio.
  fabrica: COLUMNAS_CENSO_FABRICA,
  // 17: las de fábrica más tipo de sangre, vía de ingreso y estudios de imagen.
  mas: [
    "cama",
    "nombre",
    "diagnostico",
    "estado",
    "pendientes",
    "medico",
    "nss",
    "agregado",
    "edad",
    "genero",
    "tipoSangre",
    "ingreso",
    "diasEstancia",
    "viaIngreso",
    "estudiosImagen",
    "laboratorios",
    "valoraciones",
  ],
};

function de<T extends string>(lista: readonly T[], valor: unknown, otro: T): T {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor)
    ? (valor as T)
    : otro;
}

/** Estilo, color y tamaño desde cualquier cosa: lo desconocido vale lo de `base`. */
export function normalizarEstiloImpreso(
  entrada: unknown,
  base: EstiloImpreso = ESTILO_IMPRESO_FABRICA,
): EstiloImpreso {
  const e = entrada && typeof entrada === "object" ? (entrada as Record<string, unknown>) : {};
  return {
    estilo: de(ESTILOS, e.estilo, base.estilo),
    color: de(COLORES, e.color, base.color),
    tamano: de(TAMANOS, e.tamano, base.tamano),
    papel: de(PAPELES, e.papel, base.papel),
  };
}

/** Todas las opciones del papel; lo desconocido vale lo de `base` (columnas «como en pantalla», con filtros). */
export function normalizarOpcionesImpreso(
  entrada: unknown,
  base: EstiloImpreso = ESTILO_IMPRESO_FABRICA,
): OpcionesImpreso {
  const e = entrada && typeof entrada === "object" ? (entrada as Record<string, unknown>) : {};
  return {
    ...normalizarEstiloImpreso(e, base),
    columnas: de(PREAJUSTES_COLUMNAS, e.columnas, "pantalla"),
    filtros: e.filtros !== false,
    anexoRecomendaciones: e.anexoRecomendaciones !== false,
    ...(typeof e.filas === "string" && (FILAS as readonly string[]).includes(e.filas)
      ? { filas: e.filas as FilasImpreso }
      : {}),
  };
}

export function mismoEstilo(a: EstiloImpreso, b: EstiloImpreso): boolean {
  return (
    a.estilo === b.estilo && a.color === b.color && a.tamano === b.tamano && a.papel === b.papel
  );
}

/** Lo que el modal dice de los pacientes: «30 de 30» o «8 de 30 · filtrado». */
export function textoPacientesImpreso(salen: number, total: number): string {
  return salen < total ? `${salen} de ${total} · filtrado` : `${salen} de ${total}`;
}

/**
 * Lo que se guarda en la base (0360/0430): sin `papel` cuando es carta, así lo guardado antes de
 * 0430 y lo de fábrica siguen siendo iguales a sí mismos.
 */
export function estiloParaGuardar(e: EstiloImpreso): Omit<EstiloImpreso, "papel"> & {
  papel?: PapelImpreso;
} {
  const { papel, ...resto } = e;
  return papel === "carta" ? resto : { ...resto, papel };
}
