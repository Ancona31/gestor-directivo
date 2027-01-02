/**
 * Lo que la pantalla «Mi servicio» necesita de una vez (lo que hoy junta `quirofano/page.tsx`): la
 * semana (o el mes), la cola, la huella del tiempo real, urgencias de la guardia, «sin cierre», «sin
 * código», hojas quirúrgicas impresas y «falta decir cómo sale». Recibe el
 * cliente (patrón MCP); quién ve qué lo decide la base.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCambiosDesde } from "@/lib/datos/cambios";
import { esCursor, type Cambio } from "@/lib/en-vivo/cursor";
import type { CirujanoParaElegir } from "@/lib/dominio/quirofano/cirujanos";
import { esFecha, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  destinoDe,
  rangoDeHuella,
  type RangoMs,
  type VistaMs,
} from "@/lib/dominio/quirofano/mi-servicio/periodo";
import type {
  CirugiaMs,
  ColaMs,
  DiaMesMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { LeidoDeUnos, SemanaVista } from "@/lib/dominio/quirofano/mi-servicio/unos";
import { leerFaltaMaterialUsado, type FaltaMaterialUsado } from "@/lib/datos/material/usado";
import { huellaDeLoLeido, leerHuellaEnVivo } from "../../en-vivo";
import { leerSinCierre, leerSinComoSale, leerSinIngresar } from "../cierre";
import { leerHuellaDeQuirofano, leerVersionQuirofano } from "../en-vivo";
import { leerCirugiasSinCodigo } from "../programar";
import { leerUrgenciasDeLaGuardia, type UrgenciasDeLaGuardia } from "../urgencias";
import {
  COLA_VACIA,
  leerColaMiServicio,
  leerMiServicioMes,
  leerMiServicioSemana,
  leerRenglonesMs,
} from "./lecturas";

export type { VistaMs };

export interface CargaMiServicio {
  /** null: el servicio aún no tiene quirófano (o la sesión no lo ve). */
  lectura: LecturaMiServicio | null;
  cola: ColaMs;
  mes?: DiaMesMs[];
  vista: VistaMs;
  /** El día que se abre (Día) o del que sale la semana / el mes. */
  dia: string;
  hoy: string;
  zona: string;
  huella: string | null;
  urgencias: UrgenciasDeLaGuardia | null;
  sinCierre: Awaited<ReturnType<typeof leerSinCierre>>;
  sinCodigo: Awaited<ReturnType<typeof leerCirugiasSinCodigo>>;
  /** Cerradas a las que les falta el material usado (1288). */
  faltaUsado: FaltaMaterialUsado[];
  /** Los médicos del servicio que pueden operar (para cambiar el cirujano en la ficha). */
  cirujanos: CirujanoParaElegir[];
  /** cirugia_id de las que ya tienen su hoja quirúrgica impresa. */
  hojasImpresas: string[];
  /** cirugia_id de las operadas de un internado sin «¿Cómo sale?». */
  sinComoSale: string[];
  /** Operadas de consulta externa cuyo ingreso no se pudo crear (1261). */
  sinIngresar: string[];
}

/** «Sin cierre», «sin código» y «falta material usado» (las pastillas de la barra). */
export type AvisosMs = Pick<CargaMiServicio, "sinCierre" | "sinCodigo" | "faltaUsado">;

/**
 * Los pendientes de la barra. «Sin cierre» y «sin código», solo para quien programa; el material usado
 * lo completa cualquiera del servicio.
 */
export async function leerAvisosMs(cliente: ClienteSupabase, programa = true): Promise<AvisosMs> {
  const [sinCierre, sinCodigo, falta] = await Promise.all([
    programa ? leerSinCierre(cliente).catch(() => []) : [],
    programa ? leerCirugiasSinCodigo(cliente).catch(() => []) : [],
    leerFaltaMaterialUsado(cliente).catch(() => null),
  ]);
  return { sinCierre, sinCodigo, faltaUsado: falta?.resultado.ok ? falta.resultado.valor : [] };
}

export interface RelecturaMs {
  huella: string | null;
  semana: LecturaMiServicio | null;
  cola: ColaMs | null;
  avisos: AvisosMs | null;
  /** Con el registro de cambios: lo demás que venía con la página. */
  resto?: RestoMs;
}

/** Lo de la página que la relectura del teléfono trae solo con el registro de cambios. */
export type RestoMs = Pick<SemanaMs, "sinComoSale" | "sinIngresar" | "hojasImpresas"> &
  Partial<Pick<CargaMiServicio, "urgencias">>;

/**
 * Las urgencias en una relectura, solo con el registro de cambios: ahí lo leído debe traer todo lo que la
 * huella dice que trae, porque la página no se vuelve a pedir por eso. undefined: se quedan las de antes.
 */
const urgenciasSiCursor = (cliente: ClienteSupabase, huella: string | null) =>
  esCursor(huella)
    ? leerUrgenciasDeLaGuardia(cliente).then(
        (u) => u ?? undefined,
        () => undefined,
      )
    : undefined;

/**
 * Lo que el teléfono vuelve a leer tras guardar o con un aviso: la semana que mira, la cola y los
 * pendientes. La huella va ANTES (como en la carga): un cambio en medio, a lo más, pide otra lectura.
 */
export async function releerMiServicio(
  cliente: ClienteSupabase,
  d: { lunes: string | null; programa: boolean },
): Promise<RelecturaMs> {
  const lunes = d?.lunes && esFecha(d.lunes) ? d.lunes : null;
  const huella = lunes ? await leerHuellaDeQuirofano(cliente, lunes, sumarDias(lunes, 6)) : null;
  const [semana, cola, avisos, urgencias] = await Promise.all([
    !lunes
      ? null
      : (esCursor(huella)
          ? leerSemana(cliente, lunes)
          : leerMiServicioSemana(cliente, { lunes })
        ).catch(() => null),
    leerColaMiServicio(cliente).catch(() => null),
    leerAvisosMs(cliente, d?.programa).catch(() => null),
    urgenciasSiCursor(cliente, huella),
  ]);
  const entera = semana && "lectura" in semana ? semana : null;
  // COLA_VACIA es una lectura que falló (una cola sin nadie es otro objeto): se queda la de antes.
  return {
    huella: huellaDeLoLeido(cliente, huella),
    semana: entera ? entera.lectura : (semana as LecturaMiServicio | null),
    cola: cola === COLA_VACIA ? null : cola,
    avisos,
    ...(entera
      ? {
          resto: {
            sinComoSale: entera.sinComoSale,
            sinIngresar: entera.sinIngresar,
            hojasImpresas: entera.hojasImpresas,
            ...(urgencias === undefined ? {} : { urgencias }),
          },
        }
      : {}),
  };
}

export interface PedidoDeUnos {
  ids: string[];
  dias: string[];
  lunes: string;
  programa: boolean;
  /** El cursor desde el que también se dice qué cambió. */
  desde?: string | null;
}

/** Lo leído de unos cuantos, para unirlo a lo que se ve (`unirLoDeUnos`). */
export type UnosMs = LeidoDeUnos & {
  huella: string | null;
  avisos: AvisosMs;
  urgencias?: CargaMiServicio["urgencias"];
  /** Lo que cambió desde `desde` hasta ese cursor: se preguntó antes de leer, así que lo leído lo trae. */
  cambios?: { cursor: string; de: readonly Cambio[] | "todo" };
};

/**
 * Cuando otra persona guarda: solo los renglones de quienes cambiaron y los días donde salen, con los
 * pendientes de la barra. El cursor va en la misma lectura y lo demás sale después: trae al menos eso. Solo con
 * el registro de cambios. null: no se pudo; hay que leer completo.
 */
export async function releerUnosMs(
  cliente: ClienteSupabase,
  d: PedidoDeUnos,
): Promise<UnosMs | null> {
  const deTextos = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === "string");
  if (!deTextos(d?.ids) || !deTextos(d.dias) || !d.dias.every(esFecha) || !esFecha(d.lunes))
    return null;
  const desde = esCursor(d.desde)
    ? await leerCambiosDesde(cliente, d.desde!).catch(() => null)
    : null;
  const r = await leerRenglonesMs(cliente, d);
  if (!r || !esCursor(r.cursor)) return null;
  const [semana, avisos, urgencias] = await Promise.all([
    r.semana && conSusOperadas(cliente, r.semana),
    leerAvisosMs(cliente, d.programa),
    urgenciasSiCursor(cliente, r.cursor),
  ]);
  const { hoy, ids, cola, orden, relojes, cursor } = r;
  return {
    ...{ hoy, ids, cola, orden, relojes, semana, avisos },
    ...(urgencias === undefined ? {} : { urgencias }),
    ...(desde?.acceso ? { cambios: { cursor: desde.cursor, de: desde.cambios } } : {}),
    huella: huellaDeLoLeido(cliente, cursor),
  };
}

const VISTAS: readonly VistaMs[] = ["dia", "semana", "mes"];

/** Todas las cirugías del servicio en la lectura (lo prestado a otro no; turnos, no realizadas y fuera de turno). */
export function cirugiasDeLectura(l: LecturaMiServicio): CirugiaMs[] {
  return [
    ...l.turnos.flatMap((t) => [
      ...t.espacios
        .filter((e) => !e.prestamo)
        .map((e) => e.cirugia)
        .filter((c): c is CirugiaMs => !!c),
      ...t.noRealizadas,
    ]),
    ...l.fueraDeTurno,
  ];
}

/** La semana con lo que depende de sus operadas. */
export type SemanaMs = SemanaVista;

async function leerSemana(cliente: ClienteSupabase, dia: string): Promise<SemanaMs | null> {
  const lectura = await leerMiServicioSemana(cliente, { lunes: lunesDe(dia) });
  return lectura && conSusOperadas(cliente, lectura);
}

async function conSusOperadas(
  cliente: ClienteSupabase,
  lectura: LecturaMiServicio,
): Promise<SemanaMs> {
  const cirugias = cirugiasDeLectura(lectura);
  const operadas = cirugias
    .filter((c) => c.estadoChip === "operada")
    .map((c) => ({
      cirugia_id: c.cirugiaId,
      estancia_id: c.ref.tipo === "estancia" ? c.ref.id : null,
    }));
  const [sinComoSale, sinIngresar] = await Promise.all([
    leerSinComoSale(cliente, operadas).catch(() => new Set<string>()),
    leerSinIngresar(cliente, operadas).catch(() => new Set<string>()),
  ]);
  return {
    lectura,
    hojasImpresas: cirugias.filter((c) => c.hojaImpresa).map((c) => c.cirugiaId),
    sinComoSale: [...sinComoSale],
    sinIngresar: [...sinIngresar],
  };
}

const leerHuella = (cliente: ClienteSupabase, r: RangoMs) =>
  leerHuellaDeQuirofano(cliente, r.desde, r.hasta);

export interface PeriodoMs {
  semana?: SemanaMs;
  mes?: DiaMesMs[];
  huella?: string | null;
}

/**
 * Solo la semana (Día y Semana) o solo el mes de ese día, para pasar de uno a otro sin volver a cargar
 * la página. Con `rango` (los días que dejaron de estar cubiertos), también su huella, ANTES que los
 * datos. null: no se pudo leer.
 */
export async function leerPeriodoMs(
  cliente: ClienteSupabase,
  d: { vista: VistaMs; dia: string; rango?: RangoMs },
): Promise<PeriodoMs | null> {
  if (!VISTAS.includes(d?.vista) || !esFecha(d.dia)) return null;
  const huella = d.rango ? await leerHuella(cliente, d.rango) : undefined;
  const con = () => (d.rango ? { huella: huellaDeLoLeido(cliente, huella ?? null) } : {});
  if (d.vista === "mes") {
    const mes = await leerMiServicioMes(cliente, { mes: d.dia });
    return mes && { mes, ...con() };
  }
  const semana = await leerSemana(cliente, d.dia);
  return semana && { semana, ...con() };
}

export interface VecinasMs {
  /** El lunes de la semana de en medio (la que se ve). */
  lunes: string;
  huella: string;
  semanas: SemanaMs[];
}

/**
 * La semana anterior y la siguiente a la de ese lunes, juntas, para adelantarlas. Su huella (Quirófano y
 * Piso: enseñan la cama y lo del internamiento), ANTES que los datos; si es la misma que ya se tiene, no
 * se leen otra vez. null: no se pudo leer.
 */
export async function leerVecinasMs(
  cliente: ClienteSupabase,
  d: { lunes: string; huella?: string | null },
): Promise<VecinasMs | { igual: true } | null> {
  if (!esFecha(d?.lunes) || lunesDe(d.lunes) !== d.lunes) return null;
  const [antes, despues] = [sumarDias(d.lunes, -7), sumarDias(d.lunes, 7)];
  const [deQuirofano, dePiso] = await Promise.all([
    // La de siempre, no el cursor: aquí solo sirve saber si es la misma.
    leerVersionQuirofano(cliente, antes, sumarDias(despues, 6)),
    leerHuellaEnVivo(cliente),
  ]);
  if (!deQuirofano || !dePiso) return null;
  const huella = `${deQuirofano}|${dePiso}`;
  if (huella === d.huella) return { igual: true };
  const [a, b] = await Promise.all([leerSemana(cliente, antes), leerSemana(cliente, despues)]);
  return (
    a &&
    b && { lunes: d.lunes, huella: huellaDeLoLeido(cliente, huella) ?? huella, semanas: [a, b] }
  );
}

/** Lo que cambia al guardar algo en el tablero, además de la semana y el mes. */
export type ReleidoMs = PeriodoMs & {
  semana: SemanaMs;
  cola: ColaMs;
  avisos: AvisosMs;
  urgencias?: CargaMiServicio["urgencias"];
};

/**
 * Tras guardar en computadora: la semana (y el mes, si se ve), la cola y los pendientes, sin volver a
 * cargar la página. La huella de los días que se vigilan, ANTES que los datos. null: no se pudo leer.
 */
export async function releerMs(
  cliente: ClienteSupabase,
  d: { vista: VistaMs; dia: string; rango: RangoMs; programa: boolean },
): Promise<ReleidoMs | null> {
  if (!VISTAS.includes(d?.vista) || !esFecha(d.dia) || !d.rango) return null;
  const huella = await leerHuella(cliente, d.rango);
  const [semana, mes, cola, avisos, urgencias] = await Promise.all([
    leerSemana(cliente, d.dia),
    d.vista === "mes" ? leerMiServicioMes(cliente, { mes: d.dia }) : null,
    leerColaMiServicio(cliente),
    leerAvisosMs(cliente, d.programa),
    urgenciasSiCursor(cliente, huella),
  ]);
  if (!semana || cola === COLA_VACIA || (d.vista === "mes" && !mes)) return null;
  return {
    semana,
    ...(mes ? { mes } : {}),
    cola,
    avisos,
    ...(urgencias === undefined ? {} : { urgencias }),
    huella: huellaDeLoLeido(cliente, huella),
  };
}

export async function cargarMiServicio(
  cliente: ClienteSupabase,
  d: { vista?: string | null; fecha?: string | null },
): Promise<CargaMiServicio> {
  const fecha = d?.fecha && esFecha(d.fecha) ? d.fecha : null;
  // Lo que no espera a «hoy»: las urgencias y, si la dirección trae el día, la huella.
  const huellaDe = (hoy: string) =>
    leerHuella(cliente, rangoDeHuella(destinoDe(d?.vista, fecha, hoy)));
  const adelantada = fecha ? huellaDe(fecha) : null;
  const porUrgencias = leerUrgenciasDeLaGuardia(cliente).catch(() => null);
  // «Hoy» de la unidad lo da la base (una lectura corta).
  const { data } = await cliente
    .schema("app")
    .rpc("tablero_servicio", { p_desde: "2000-01-01", p_hasta: "2000-01-01" });
  const corta = data as {
    hoy?: string;
    zona: string;
    puede_programar?: boolean;
    cirujanos?: CargaMiServicio["cirujanos"];
  } | null;
  const hoy = corta?.hoy ?? null;
  const desde = hoy ?? fecha;
  const { vista, dia } = desde
    ? destinoDe(d?.vista, fecha, desde)
    : { vista: "semana" as const, dia: "" };
  const cirujanos = corta?.cirujanos ?? [];
  const zona = corta?.zona ?? "";
  const vacia = async (): Promise<CargaMiServicio> => ({
    lectura: null,
    cola: COLA_VACIA,
    vista,
    dia,
    hoy: hoy ?? dia,
    zona,
    huella: null,
    urgencias: await porUrgencias,
    sinCierre: [],
    sinCodigo: [],
    faltaUsado: [],
    cirujanos,
    hojasImpresas: [],
    sinComoSale: [],
    sinIngresar: [],
  });
  if (!hoy) return vacia();
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const huella = await (adelantada ?? huellaDe(hoy));
  const programa = corta?.puede_programar === true;
  const [semana, cola, mes, avisos, urgencias] = await Promise.all([
    leerSemana(cliente, dia),
    leerColaMiServicio(cliente),
    vista === "mes" ? leerMiServicioMes(cliente, { mes: dia }) : null,
    leerAvisosMs(cliente, programa),
    porUrgencias,
  ]);
  // Sin quirófano estrenado (el servicio aún no está en el hospital) no hay tablero que mostrar.
  if (!semana?.lectura.servicio) return vacia();
  const { puedeProgramar } = semana.lectura;
  // Quién programa lo dice la lectura de «Mi servicio»: si no coincide, manda ella.
  const suyos = puedeProgramar === programa ? avisos : await leerAvisosMs(cliente, puedeProgramar);
  return {
    ...semana,
    cola,
    ...(mes ? { mes } : {}),
    vista,
    dia,
    hoy,
    zona: semana.lectura.zona || zona,
    huella: huellaDeLoLeido(cliente, huella),
    urgencias,
    ...suyos,
    cirujanos,
  };
}
