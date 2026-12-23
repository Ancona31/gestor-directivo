/**
 * «Ingresos de la guardia» del Tablero del servicio (Ángel, 18 dic): los ingresos que tuvo la guardia
 * previa (la que se entrega en el último cambio de guardia) y los de la guardia actual (desde ese
 * cambio hasta ahora). El corte es la HORA DEL CAMBIO DE GUARDIA (`corte-guardia.ts`, gemela de
 * app.inicio_de_guardia en SQL), no la hora en que alguien tocó «Entregar guardia».
 *
 *  - previa = [cambio anterior, último cambio)
 *  - actual = [último cambio, ahora]
 *
 * Puras: sin red ni zona del navegador (la zona es la de la unidad; sin ella, la de fábrica).
 */
import { formatoDiagnostico, type PartesDiagnostico } from "../censo/diagnostico";
import { guardiaAnterior, guardiaDe } from "../corte-guardia";
import { paredEnZona } from "../fechas";

export interface VentanaDeGuardia {
  /** Día de guardia (AAAA-MM-DD, por la fecha en que empieza). */
  dia: string;
  desde: Date;
  hasta: Date;
}

export interface VentanasDeIngresos {
  previa: VentanaDeGuardia;
  actual: VentanaDeGuardia;
}

/** Las dos ventanas de ingresos en el instante `ahora` (zona de la unidad). */
export function ventanasDeIngresos(ahora: string | Date, zona?: string | null): VentanasDeIngresos {
  const t = typeof ahora === "string" ? new Date(ahora) : ahora;
  const actual = guardiaDe(t, zona);
  const previa = guardiaAnterior(t, zona);
  return {
    previa: { dia: previa.dia, desde: previa.desde, hasta: previa.hasta },
    actual: { dia: actual.dia, desde: actual.desde, hasta: t },
  };
}

/** Un ingreso tal como llega de la lectura (app.hoy_en_el_piso: guardia en curso y anterior). */
export interface IngresoFuente {
  estancia_id: string;
  nombre: string;
  cama: string | null;
  ingreso_en: string;
  egresado?: boolean;
  diagnostico?: PartesDiagnostico | null;
}

/** Un renglón de la lista del tablero. */
export interface IngresoDelTablero {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  diagnostico: string;
  /** «HH:MM» de pared en la zona de la unidad. */
  hora: string;
  /** Fecha de pared (AAAA-MM-DD) del ingreso. */
  fecha: string;
  egresado: boolean;
}

export interface GrupoDeIngresos {
  dia: string;
  /** Nombre (letra) de la guardia de ese día; null sin rol. */
  guardia: string | null;
  lista: IngresoDelTablero[];
}

export interface IngresosDeLaGuardia {
  previa: GrupoDeIngresos;
  actual: GrupoDeIngresos;
}

/**
 * Reparte los ingresos (de una o varias listas; sin repetir estancia) en la guardia previa y la
 * actual por la hora de ingreso; lo que cae fuera de las dos ventanas no entra. Cada grupo, del más
 * antiguo al más reciente.
 */
export function ingresosDeLaGuardia(e: {
  ingresos: readonly IngresoFuente[];
  ahora: string | Date;
  zona?: string | null;
  /** Fecha → guardia de ese día (app.calendario_guardias). */
  guardias?: Readonly<Record<string, string | null>>;
}): IngresosDeLaGuardia {
  const v = ventanasDeIngresos(e.ahora, e.zona);
  const vistos = new Set<string>();
  const previa: IngresoDelTablero[] = [];
  const actual: IngresoDelTablero[] = [];
  const ordenados = [...e.ingresos].sort(
    (a, b) => Date.parse(a.ingreso_en) - Date.parse(b.ingreso_en),
  );
  for (const i of ordenados) {
    const t = Date.parse(i.ingreso_en);
    if (!Number.isFinite(t) || vistos.has(i.estancia_id)) continue;
    const grupo =
      t >= v.previa.desde.getTime() && t < v.previa.hasta.getTime()
        ? previa
        : t >= v.actual.desde.getTime() && t <= v.actual.hasta.getTime()
          ? actual
          : null;
    if (!grupo) continue;
    vistos.add(i.estancia_id);
    const pared = paredEnZona(new Date(t), e.zona);
    grupo.push({
      estanciaId: i.estancia_id,
      cama: i.cama,
      nombre: i.nombre,
      diagnostico: formatoDiagnostico(i.diagnostico ?? {}),
      hora: pared.slice(11, 16),
      fecha: pared.slice(0, 10),
      egresado: Boolean(i.egresado),
    });
  }
  const letra = (dia: string) => e.guardias?.[dia] ?? null;
  return {
    previa: { dia: v.previa.dia, guardia: letra(v.previa.dia), lista: previa },
    actual: { dia: v.actual.dia, guardia: letra(v.actual.dia), lista: actual },
  };
}

/** «Guardia B» o, sin rol, «Guardia previa» / «Guardia actual». */
export function nombreGrupo(g: GrupoDeIngresos, cual: "previa" | "actual"): string {
  return g.guardia ? `Guardia ${g.guardia}` : `Guardia ${cual}`;
}
