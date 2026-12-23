/**
 * Lógica pura de las pantallas de Configuración del quirófano (Q1P): lo que pinta cada control de
 * «Servicios» y «Festivos» (las salas viven en «Salas y horario» desde S5). Sin React ni red. Las
 * reglas de fondo son de `tramos.ts` y `festivos.ts` (Q1, Q1F): aquí solo se traducen a renglones
 * de la pantalla.
 */

import { festivosDeFabrica, FESTIVOS_DE_FABRICA, type ClaveFestivo } from "./festivos";
import type { CasillaSemana, SalaConfig } from "./tramos";

// ── Salas de un servicio (para avisar antes de quitarlo en Servicios del hospital) ─────────

/** Las casillas de la semana tipo que son de un servicio. */
export function casillasDelServicio(sala: SalaConfig, servicioHospitalId: string): CasillaSemana[] {
  return sala.semana.filter(
    (c) => c.asignacion === "servicio" && c.servicioHospitalId === servicioHospitalId,
  );
}

/** Las salas (vivas) donde aparece un servicio: fija, en la lista o con casillas. */
export function salasDelServicio(
  salas: readonly SalaConfig[],
  servicioHospitalId: string,
): SalaConfig[] {
  return salas.filter(
    (s) =>
      s.fija === servicioHospitalId ||
      (s.admite === "lista" && s.permitidos.includes(servicioHospitalId)) ||
      casillasDelServicio(s, servicioHospitalId).length > 0,
  );
}

// ── Festivos ─────────────────────────────────────────────────────────────────

/** Un cambio de la unidad sobre los festivos (la lectura `leerCambiosDeFestivos`). */
export interface CambioFestivoPantalla {
  id: string;
  fecha: string;
  nombre: string;
  cambio: "agregado" | "quitado";
  version: number;
  deFabrica: boolean;
  anulado: boolean;
}

/** Qué hace el interruptor de un renglón al tocarlo. */
export type AccionFestivo =
  | { tipo: "quitar"; fecha: string; version: number | null }
  | { tipo: "anular"; id: string; version: number }
  | { tipo: "agregar"; fecha: string; nombre: string };

export interface RenglonFestivo {
  /** Clave estable para React y las pruebas. */
  clave: string;
  fecha: string;
  nombre: string;
  /** «primer lunes de febrero», «cambia con la Semana Santa»… (solo los de fábrica que se mueven). */
  regla: string | null;
  vigente: boolean;
  /** Lo que hace el interruptor. */
  accion: AccionFestivo;
}

/**
 * Los renglones de la pantalla de festivos de un año: los de fábrica del contrato colectivo (y la
 * jornada electoral sembrada) con su interruptor, y los que agregó el jefe. Lo apagado se apaga
 * con un cambio «quitado» (fábrica) o anulando el agregado; lo encendido vuelve anulando el
 * «quitado» o agregando de nuevo.
 */
export function renglonesDeFestivos(
  anio: number,
  cambios: readonly CambioFestivoPantalla[],
): { fabrica: RenglonFestivo[]; agregados: RenglonFestivo[] } {
  const delAnio = cambios.filter((c) => c.fecha.startsWith(`${anio}-`));
  const vigentes = new Map<string, CambioFestivoPantalla>();
  for (const c of delAnio) if (!c.anulado && !vigentes.has(c.fecha)) vigentes.set(c.fecha, c);
  const regla = new Map<ClaveFestivo, string | null>(
    FESTIVOS_DE_FABRICA.map((f) => [f.clave, f.regla]),
  );
  const fechasFabrica = new Set<string>();
  const fabrica: RenglonFestivo[] = festivosDeFabrica(anio).map((f) => {
    fechasFabrica.add(f.fecha);
    const c = vigentes.get(f.fecha);
    const quitado = c?.cambio === "quitado";
    return {
      clave: f.clave,
      fecha: f.fecha,
      nombre: c?.cambio === "agregado" ? c.nombre : f.nombre,
      regla: regla.get(f.clave) ?? null,
      vigente: !quitado,
      accion:
        quitado && c
          ? { tipo: "anular", id: c.id, version: c.version }
          : { tipo: "quitar", fecha: f.fecha, version: c?.version ?? null },
    };
  });

  // Los agregados (fuera de las fechas de fábrica), uno por fecha: el vigente o, si no hay, el
  // último anulado (para volver a encenderlo).
  const porFecha = new Map<string, CambioFestivoPantalla>();
  for (const c of delAnio) {
    if (c.cambio !== "agregado" || fechasFabrica.has(c.fecha)) continue;
    const previo = porFecha.get(c.fecha);
    if (!previo || (previo.anulado && !c.anulado)) porFecha.set(c.fecha, c);
  }
  const deFabrica: RenglonFestivo[] = [];
  const agregados: RenglonFestivo[] = [];
  for (const c of [...porFecha.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) {
    const r: RenglonFestivo = {
      clave: `agregado-${c.fecha}`,
      fecha: c.fecha,
      nombre: c.nombre,
      regla: null,
      vigente: !c.anulado,
      accion: c.anulado
        ? { tipo: "agregar", fecha: c.fecha, nombre: c.nombre }
        : { tipo: "anular", id: c.id, version: c.version },
    };
    // La jornada electoral sembrada es de fábrica: va con los del contrato.
    (c.deFabrica ? deFabrica : agregados).push(r);
  }
  const todosFabrica = [...fabrica, ...deFabrica].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  return { fabrica: todosFabrica, agregados };
}
