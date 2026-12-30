/**
 * «Listos para programar» y «Programados» de Hoy en el piso (opción B, decisiones del 2 dic).
 * Reglas puras sobre los renglones del censo que ya recibe todo el personal del servicio con su
 * sesión (app.censo_del_dia, RLS): nada nuevo sale de la base y nada depende del jefe.
 *
 *  - Listo para programar: «Programar cirugía» abierto en condición «listo» (la viva: la guardada,
 *    o «le falta» si al leer ya no cumple o algo lo detiene, `estadoProgramar`) y sin cirugía con
 *    fecha. Nadie confirma (0451): cada renglón lleva su evidencia, sus recomendaciones y lo que lo
 *    detiene sin sacarlo (material, tiempo).
 *  - Desde cuándo está listo: el último «nace» o «listo» de su linaje (`listo_desde`, lo calcula
 *    app.programar_json_de); si no hay, su nacimiento; y si la base aún lo guarda «le falta» pero
 *    ya cumple, desde ahora.
 *  - Programados: las cirugías con fecha que aún no se operan, por día. Sin hora, sala ni cirujano
 *    (eso es de Quirófano, en espera).
 */
import { formatoDiagnostico, formatoProcedimiento } from "../censo/diagnostico";
import type { FilaCenso, ProgramarCirugia } from "../censo/fila";
import { pasaDelUmbral, UMBRAL_ANTIGUEDAD_FABRICA } from "../censo/antiguedad";
import { rutaProgramar, type RenglonProgramacion } from "../censo/programacion";
import { rutaFichaPendiente } from "../censo/antiguos";
import {
  GRUPO_PELOTA,
  ORDEN_PELOTA,
  pelotaDelPaciente,
  totalDePelota,
  type PelotaDelPaciente,
} from "../censo/pelota";
import {
  avisoLabs,
  estadoProgramar,
  evidenciaProgramar,
  leyendasDeListo,
  recomendacionesDeFila,
  type Recomendacion,
} from "../censo/recomendaciones";
import { paredEnZona } from "../fechas";
import { valoracionesAntiguas, type AvisoValoracionAntigua } from "../censo/revaloracion";
import type { SuspensionDelPiso } from "./tablero";

type Fila = Pick<
  FilaCenso,
  "estancia_id" | "cama" | "cama_ajena" | "espera_cama" | "diagnostico" | "programar" | "cirugia"
> & { paciente: Pick<FilaCenso["paciente"], "nombre"> } & Partial<
    Pick<
      FilaCenso,
      | "valoraciones"
      | "vigencia_labs"
      | "recomendaciones_servicios"
      | "pendientes"
      | "semaforo"
      | "protocolo"
    >
  >;

const DIA_MS = 86_400_000;

/** Fecha de calendario (AAAA-MM-DD) de un instante en la zona del servicio (la de fábrica si no). */
export function fechaDelDia(instante: Date, zona?: string | null): string {
  return paredEnZona(instante, zona).slice(0, 10);
}

/** Días de calendario entre dos fechas AAAA-MM-DD (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
}

/** ¿Tiene una cirugía con fecha que aún no se opera? */
export function tieneFechaQuirurgica(f: Pick<FilaCenso, "cirugia">): boolean {
  return f.cirugia?.estado === "programada" && Boolean(f.cirugia.fecha_programada);
}

/**
 * Desde cuándo está listo un «Programar» (ver arriba); null si hoy no está listo. `ahora` es el
 * instante de la lectura (no el reloj del aparato).
 */
export function listoDesde(p: ProgramarCirugia, ahora: string): string | null {
  if (estadoProgramar(p).condicion !== "listo") return null;
  if (p.condicion !== "listo") return ahora;
  return p.listo_desde ?? p.desde;
}

export interface ListoParaProgramar {
  estanciaId: string;
  pendienteId: string;
  cama: string | null;
  camaAjena: boolean;
  /** Sin cama, esperando en urgencias. */
  enEspera: boolean;
  nombre: string;
  /** `CÓDIGO - Complemento` (el procedimiento aún no existe: se captura al programar). */
  diagnostico: string;
  /** «VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic». */
  evidencia: string;
  /** Lo que dejaron escrito las valoraciones «Apto con recomendaciones». */
  recomendaciones: Recomendacion[];
  /** Lo que lo detiene sin sacarlo de Listos: «Espera material · 3 d». */
  leyendas: string[];
  /** «Labs vencen en 3 días» (antes de vencer). */
  avisoLabs: string | null;
  listoDesde: string;
  /** Días de calendario que lleva listo (0 = quedó listo hoy). */
  dias: number;
  /**
   * «Se opera aceptando el riesgo» (0467): entra como urgencia; la leyenda lleva la nota del jefe.
   * null si no.
   */
  urgencia: string | null;
  /** La valoración apta de 30 días o más: avisa y deja «Pedir revaloración» (no bloquea). */
  valoracionAntigua: AvisoValoracionAntigua[];
}

/** Listos sin fecha, del que más lleva esperando al más reciente. */
export function listosParaProgramar(
  filas: readonly Fila[],
  ahora: string,
  zona?: string | null,
): ListoParaProgramar[] {
  const hoy = fechaDelDia(new Date(ahora), zona);
  const out: ListoParaProgramar[] = [];
  for (const f of filas) {
    const p = f.programar;
    if (!p || tieneFechaQuirurgica(f)) continue;
    const desde = listoDesde(p, ahora);
    if (!desde) continue;
    out.push({
      estanciaId: f.estancia_id,
      pendienteId: p.pendiente_id,
      cama: f.cama,
      camaAjena: Boolean(f.cama_ajena),
      enEspera: f.cama === null && Boolean(f.espera_cama),
      nombre: f.paciente.nombre,
      diagnostico: formatoDiagnostico(f.diagnostico),
      evidencia: evidenciaProgramar({
        valoraciones: f.valoraciones ?? { vpo: null, vpa: null },
        vigencia_labs: f.vigencia_labs,
        protocolo: f.protocolo,
      }),
      recomendaciones: recomendacionesDeFila(f),
      leyendas: leyendasDeListo(p, ahora, zona),
      avisoLabs: avisoLabs(f.vigencia_labs),
      listoDesde: desde,
      dias: Math.max(0, diasEntre(fechaDelDia(new Date(desde), zona), hoy)),
      urgencia: f.semaforo?.urgencia
        ? `Urgencia · se opera aceptando el riesgo: ${f.semaforo.urgencia.nota}`
        : null,
      valoracionAntigua: f.semaforo?.urgencia
        ? []
        : valoracionesAntiguas(f.valoraciones, hoy, {
            vpo: f.pendientes?.some((x) => x.tipo === "vpo"),
            vpa: f.pendientes?.some((x) => x.tipo === "vpa"),
          }),
    });
  }
  return out.sort(
    (a, b) =>
      Date.parse(a.listoDesde) - Date.parse(b.listoDesde) || a.nombre.localeCompare(b.nombre, "es"),
  );
}

/**
 * «Les falta algo» (mudada del tablero del jefe a Resumen de piso; punto 31 del 2 dic): los
 * «Programar cirugía» abiertos, sin fecha, que HOY no están listos con la MISMA regla viva de
 * «Listos para programar» (`estadoProgramar`). Entre las dos secciones está todo lo que espera
 * fecha: ninguno sale en las dos ni se pierde.
 *
 * Por renglón, con lo que el censo ya trae al personal:
 *  - qué falta: lo del protocolo (labs vencidos…) y lo que lo detiene (piel o infección, otro);
 *  - desde cuándo: el último «le falta» de su linaje (`le_falta_desde`); si solo lo sabe la
 *    lectura (vencieron los labs y aún no corre la sincronización), desde ahora;
 *  - alerta (naranja): el pendiente de algo que lo detiene pasa del umbral de pendientes antiguos.
 * Del que más lleva esperando al más reciente.
 */
export function lesFaltaAlgo(
  filas: readonly Fila[],
  ahora: string,
  umbralHoras: number = UMBRAL_ANTIGUEDAD_FABRICA,
): RenglonProgramacion[] {
  const out: RenglonProgramacion[] = [];
  for (const f of filas) {
    const p = f.programar;
    if (tieneFechaQuirurgica(f) || f.cirugia?.estado === "realizada") continue;
    // Entrega 6: quién tiene la pelota (la misma regla de la ficha, el pase y el jefe).
    const pelota = f.pendientes
      ? pelotaDelPaciente({ ...f, pendientes: f.pendientes }, ahora)
      : null;
    if (!p) {
      // Sin «Programar» abierto (lo cerró el «no apto»): la valoración viva también espera fecha.
      const m = f.pendientes?.find((x) => x.hilo?.madre && x.hilo.vueltas.length > 0);
      if (!m || !pelota) continue;
      out.push({
        pendienteId: m.id,
        estanciaId: f.estancia_id,
        cama: f.cama,
        camaAjena: Boolean(f.cama_ajena),
        nombre: f.paciente.nombre,
        diagnostico: formatoDiagnostico(f.diagnostico),
        nacioEn: m.nacio_en ?? m.creado_en,
        desde: pelota.desde ?? ahora,
        falta: pelota.detalle,
        faltanteEnAlerta: false,
        ruta: rutaFichaPendiente({ estancia_id: f.estancia_id, pendiente_id: m.id }),
        ...camposPelota(pelota, ahora),
      });
      continue;
    }
    const { condicion, falta } = estadoProgramar(p);
    if (condicion === "listo") continue;
    const texto = falta.join(" · ") || "Lo que se pidió";
    out.push({
      pendienteId: p.pendiente_id,
      estanciaId: f.estancia_id,
      cama: f.cama,
      camaAjena: Boolean(f.cama_ajena),
      nombre: f.paciente.nombre,
      diagnostico: formatoDiagnostico(f.diagnostico),
      nacioEn: p.desde,
      desde: (p.condicion === "le_falta" ? p.le_falta_desde : null) ?? ahora,
      falta: texto,
      faltanteEnAlerta: (p.detenciones ?? []).some(
        (d) => d.bloquea && pasaDelUmbral(d.desde, umbralHoras, ahora),
      ),
      ruta: rutaProgramar({ estancia_id: f.estancia_id, pendiente_id: p.pendiente_id }),
      ...(pelota
        ? { ...camposPelota(pelota, ahora), ...(pelota.tipo ? {} : { detalle: texto }) }
        : {
            pelota: "residente" as const,
            grupo: GRUPO_PELOTA.residente,
            detalle: texto,
            pelotaDesde: (p.condicion === "le_falta" ? p.le_falta_desde : null) ?? ahora,
          }),
    });
  }
  // Por quién tiene la pelota (lo que pide actuar primero) y, dentro, del que más lleva.
  return out.sort(
    (a, b) =>
      ORDEN_PELOTA.indexOf(a.pelota ?? "residente") -
        ORDEN_PELOTA.indexOf(b.pelota ?? "residente") ||
      Date.parse(a.pelotaDesde ?? a.desde) - Date.parse(b.pelotaDesde ?? b.desde) ||
      Date.parse(a.nacioEn) - Date.parse(b.nacioEn) ||
      a.pendienteId.localeCompare(b.pendienteId),
  );
}

function camposPelota(
  p: PelotaDelPaciente,
  ahora: string,
): Pick<RenglonProgramacion, "pelota" | "grupo" | "detalle" | "pelotaDesde"> {
  const total = totalDePelota(p, ahora);
  return {
    pelota: p.pelota,
    grupo: p.grupo,
    detalle: [p.detalle, total].filter(Boolean).join(" · "),
    pelotaDesde: p.desde ?? ahora,
  };
}

export interface ProgramadoDelDia {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  procedimiento: string | null;
  /** Perdió su protocolo: laboratorios vencidos (va en rojo si se opera hoy o mañana). */
  labsVencidos?: boolean;
  /** Su valoración vigente dejó recomendaciones escritas. */
  conRecomendaciones?: boolean;
}

export interface DiaProgramado {
  /** AAAA-MM-DD. */
  fecha: string;
  /** «Hoy», «Mañana», «Viernes»; antes de hoy, «Pendiente» (la fecha ya pasó y sigue sin operarse). */
  etiqueta: string;
  /** «por operar», «jue 3», «4 dic». */
  sub: string;
  /** Mañana: no se repiten (están en «Preparar para mañana»); solo su número. */
  remiteAManana: boolean;
  /** Días de calendario desde hoy (0 hoy, 1 mañana; negativo: la fecha ya pasó). */
  enDias: number;
  pacientes: ProgramadoDelDia[];
  /**
   * Las cirugías de ese día que se suspendieron o cancelaron (Quirófano, 0940): siguen a la vista,
   * atenuadas, con su motivo; no cuentan entre las programadas. Ausente si no hay.
   */
  suspendidas?: SuspensionDelPiso[];
}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
const diaMes = (fecha: string) =>
  `${Number(fecha.slice(8, 10))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`;

/** «Hoy · por operar», «Mañana · jue 3», «Viernes · 4 dic» o «Pendiente · lun 1 dic». */
export function etiquetaDelDia(fecha: string, hoy: string): { etiqueta: string; sub: string } {
  const d = diasEntre(hoy, fecha);
  const [etiqueta, sub] =
    d < 0
      ? ["Pendiente", `${DIAS_CORTOS[diaSemana(fecha)]} ${diaMes(fecha)}`]
      : d === 0
        ? ["Hoy", "por operar"]
        : d === 1
          ? ["Mañana", `${DIAS_CORTOS[diaSemana(fecha)]} ${Number(fecha.slice(8, 10))}`]
          : [DIAS[diaSemana(fecha)], diaMes(fecha)];
  return { etiqueta, sub };
}

/** «mañana», «el vie 19 dic»: el día de una reprogramación, en frase. */
export function diaEnFrase(fecha: string, hoy: string): string {
  const d = diasEntre(hoy, fecha);
  if (d === 0) return "hoy";
  if (d === 1) return "mañana";
  return `el ${DIAS_CORTOS[diaSemana(fecha)]} ${diaMes(fecha)}`;
}

/** Un día del bloque «Programados» con sus cirugías vigentes (por cama). */
export function diaProgramado(
  fecha: string,
  hoy: string,
  pacientes: readonly ProgramadoDelDia[],
): DiaProgramado {
  const d = diasEntre(hoy, fecha);
  return {
    fecha,
    ...etiquetaDelDia(fecha, hoy),
    remiteAManana: d === 1,
    enDias: d,
    pacientes: [...pacientes].sort(
      (a, b) =>
        (a.cama ?? "~").localeCompare(b.cama ?? "~", "es", { numeric: true }) ||
        a.nombre.localeCompare(b.nombre, "es"),
    ),
  };
}

/** Cirugías con fecha que aún no se operan, por día (de la más próxima a la más lejana). */
export function programadosPorDia(
  filas: readonly Fila[],
  ahora: string,
  zona?: string | null,
): { total: number; dias: DiaProgramado[] } {
  const hoy = fechaDelDia(new Date(ahora), zona);
  const porFecha = new Map<string, ProgramadoDelDia[]>();
  for (const f of filas) {
    if (!tieneFechaQuirurgica(f)) continue;
    const fecha = f.cirugia!.fecha_programada!.slice(0, 10);
    const lista = porFecha.get(fecha) ?? [];
    lista.push({
      estanciaId: f.estancia_id,
      cama: f.cama,
      nombre: f.paciente.nombre,
      // Con su código (1137), como el diagnóstico.
      procedimiento: f.cirugia!.procedimiento
        ? formatoProcedimiento({
            cie9: f.cirugia!.procedimiento_cie9,
            texto: f.cirugia!.procedimiento,
          })
        : f.cirugia!.procedimiento,
      labsVencidos: Boolean(f.vigencia_labs?.aplica && f.vigencia_labs.vencidos.length > 0),
      conRecomendaciones: recomendacionesDeFila(f).length > 0,
    });
    porFecha.set(fecha, lista);
  }
  const dias = [...porFecha.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, pacientes]) => diaProgramado(fecha, hoy, pacientes));
  return { total: dias.reduce((n, d) => n + d.pacientes.length, 0), dias };
}
