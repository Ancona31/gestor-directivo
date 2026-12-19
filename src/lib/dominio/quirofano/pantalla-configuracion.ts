/**
 * Lógica pura de las pantallas de Configuración del quirófano (Q1P): lo que pinta y lo que manda
 * cada control de «Salas y turnos», «Servicios» y «Festivos». Sin React ni red. Las reglas de
 * fondo son de `tramos.ts`, `servicios-hospital.ts` y `festivos.ts` (Q1, Q1F): aquí solo se
 * traducen a casillas, opciones y renglones de la pantalla.
 */

import { festivosDeFabrica, FESTIVOS_DE_FABRICA, type ClaveFestivo } from "./festivos";
import { ORDEN_TURNOS, type TurnoQuirurgico } from "./tiempo";
import { DIAS_SEMANA_TIPO, type CasillaSemana, type SalaConfig } from "./tramos";
import type { ServicioHospital } from "./servicios-hospital";

// ── Salas: semana tipo ───────────────────────────────────────────────────────

/** Lo que muestra una casilla de la semana tipo (día ISO × turno). */
export interface CasillaVista {
  dia: number;
  turno: TurnoQuirurgico;
  /**
   * La sala no abre ese día y turno: «Sin turno», rayada y sin menú. Se abre o se cierra en un solo
   * lugar, la rejilla de días × turnos de Configuración › Quirófano › Colegiada (1187).
   */
  apagada: boolean;
  asignacion: CasillaSemana["asignacion"];
  servicioHospitalId: string | null;
}

/** ¿Opera la sala ese turno ese día de la semana tipo? */
export function operaCasilla(
  sala: Pick<SalaConfig, "turnos" | "operaFinDeSemana">,
  dia: number,
  turno: TurnoQuirurgico,
): boolean {
  return sala.turnos.includes(turno) && (dia < 6 || sala.operaFinDeSemana);
}

/**
 * Una casilla tal como se ve (espejo de `app.tramos_de_la_unidad` sin excepciones): cerrada si la
 * sala no opera ese turno o la casilla dice «sin turno» (también en la fija, 1187); abierta, de su
 * servicio en la fija o de quien diga la semana tipo.
 */
export function casillaVista(sala: SalaConfig, dia: number, turno: TurnoQuirurgico): CasillaVista {
  const c = sala.semana.find((x) => x.dia === dia && x.turno === turno);
  const cerrada: CasillaVista = {
    dia,
    turno,
    apagada: true,
    asignacion: "sin_turno",
    servicioHospitalId: null,
  };
  if (!operaCasilla(sala, dia, turno) || c?.asignacion === "sin_turno") return cerrada;
  if (sala.fija)
    return { dia, turno, apagada: false, asignacion: "servicio", servicioHospitalId: sala.fija };
  if (!c) return cerrada;
  return {
    dia,
    turno,
    apagada: false,
    asignacion: c.asignacion,
    servicioHospitalId: c.asignacion === "servicio" ? (c.servicioHospitalId ?? null) : null,
  };
}

/** La semana tipo entera, turno por turno (renglones) y día por día (columnas). */
export function semanaVista(sala: SalaConfig): CasillaVista[][] {
  return ORDEN_TURNOS.map((turno) => DIAS_SEMANA_TIPO.map((dia) => casillaVista(sala, dia, turno)));
}

/** Los servicios del hospital que operan y siguen marcados, en el orden del catálogo. */
export function serviciosQueOperan<T extends Pick<ServicioHospital, "opera" | "quitado">>(
  servicios: readonly T[],
): T[] {
  return servicios.filter((s) => s.opera && !s.quitado);
}

/** Una opción del menú de una casilla o de una excepción. */
export type OpcionTramo =
  | { valor: "colegiada" }
  | { valor: "sin_turno" }
  | { valor: "cerrada" }
  | { valor: "servicio"; servicioHospitalId: string };

/**
 * Los servicios que puede elegir una casilla de la semana tipo: todos los que operan («Todos
 * (colegiada)») o solo los de la lista, en el orden en que se eligieron.
 */
export function serviciosDeLaSala(
  sala: Pick<SalaConfig, "admite" | "permitidos">,
  servicios: readonly ServicioHospital[],
): ServicioHospital[] {
  const operan = serviciosQueOperan(servicios);
  if (sala.admite === "todos") return operan;
  return sala.permitidos
    .map((id) => operan.find((s) => s.id === id))
    .filter((s): s is ServicioHospital => Boolean(s));
}

/**
 * Menú de una casilla abierta: «Colegiada» y los servicios que admite la sala. Sin «Sin turno»:
 * abrir o cerrar un turno es de la rejilla de Colegiada (un solo lugar por regla, 1187).
 */
export function opcionesDeCasilla(
  sala: Pick<SalaConfig, "admite" | "permitidos">,
  servicios: readonly ServicioHospital[],
): OpcionTramo[] {
  return [
    { valor: "colegiada" },
    ...serviciosDeLaSala(sala, servicios).map((s) => ({
      valor: "servicio" as const,
      servicioHospitalId: s.id,
    })),
  ];
}

/**
 * Menú de una excepción por fecha: «Cerrada», «Colegiada» y a quién se presta. Una sala fija se
 * puede prestar un día a cualquier servicio que opera (Q1, decisión 2); una de lista, solo a los
 * suyos.
 */
export function opcionesDeExcepcion(
  sala: Pick<SalaConfig, "fija" | "admite" | "permitidos">,
  servicios: readonly ServicioHospital[],
): OpcionTramo[] {
  const lista = sala.fija
    ? serviciosQueOperan(servicios)
    : serviciosDeLaSala({ admite: sala.admite, permitidos: sala.permitidos }, servicios);
  return [
    { valor: "cerrada" },
    { valor: "colegiada" },
    ...lista.map((s) => ({ valor: "servicio" as const, servicioHospitalId: s.id })),
  ];
}

/**
 * «Toda la semana igual»: lo del lunes se copia a los demás días, sábado y domingo incluidos, solo
 * entre turnos abiertos (no abre ni cierra ninguno: eso es de Colegiada).
 */
export function semanaIgualAlLunes(sala: SalaConfig): CasillaSemana[] {
  const out: CasillaSemana[] = [];
  for (const turno of ORDEN_TURNOS) {
    const lunes = casillaVista(sala, 1, turno);
    if (lunes.apagada) continue;
    for (const dia of DIAS_SEMANA_TIPO)
      if (dia !== 1 && !casillaVista(sala, dia, turno).apagada)
        out.push({
          dia,
          turno,
          asignacion: lunes.asignacion,
          servicioHospitalId: lunes.servicioHospitalId,
        });
  }
  return out;
}

export function semanaYaIgual(sala: SalaConfig): boolean {
  return semanaIgualAlLunes(sala).every((c) => {
    const actual = sala.semana.find((x) => x.dia === c.dia && x.turno === c.turno);
    return (
      (actual?.asignacion ?? "sin_turno") === c.asignacion &&
      (actual?.asignacion === "servicio" ? actual.servicioHospitalId : null) ===
        c.servicioHospitalId
    );
  });
}

/** Cuántas casillas distintas (servicios y colegiada) tiene la sala en lo que opera. */
export function valoresEnSemana(sala: SalaConfig): string[] {
  const out: string[] = [];
  for (const fila of semanaVista({ ...sala, fija: null })) {
    for (const c of fila) {
      if (c.apagada || c.asignacion === "sin_turno") continue;
      const v = c.asignacion === "colegiada" ? "colegiada" : (c.servicioHospitalId ?? "");
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

/** Las casillas de un servicio en la semana tipo (para deshacer «quitar de la lista»). */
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

/** Busca servicios por nombre o abreviatura, sin acentos ni mayúsculas; todas las palabras. */
export function buscarServicios<T extends Pick<ServicioHospital, "nombre" | "abreviatura">>(
  servicios: readonly T[],
  texto: string,
): T[] {
  const llano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const palabras = llano(texto).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [...servicios];
  return servicios.filter((s) => {
    const donde = llano(`${s.nombre} ${s.abreviatura}`);
    return palabras.every((p) => donde.includes(p));
  });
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
