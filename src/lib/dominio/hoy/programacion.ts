/**
 * «Listos para programar» y «Programados» de Hoy en el piso (opción B, decisiones del 2 dic).
 * Reglas puras sobre los renglones del censo que ya recibe todo el personal del servicio con su
 * sesión (app.censo_del_dia, RLS): nada nuevo sale de la base y nada depende del jefe.
 *
 *  - Listo para programar: «Programar cirugía» abierto en condición «listo» (la viva: la guardada,
 *    o condicionado si al leer ya no cumple, `condicionProgramar`) y sin cirugía con fecha.
 *  - Desde cuándo está listo: la MISMA regla que app.programacion_servicio() (0230, solo el jefe):
 *    el último «nace» o «listo» no deshecho de su linaje; si no hay, su nacimiento; y si la base aún
 *    lo guarda condicionado pero ya cumple, desde ahora. El linaje llega en `programar.historial`
 *    (app.programar_json_de, mismo filtro de linaje y de deshechos).
 *  - Programados: las cirugías con fecha que aún no se operan, por día. Sin hora, sala ni cirujano
 *    (eso es de Quirófano, en espera).
 */
import { condicionProgramar } from "../censo/siguiente-paso";
import { formatoDiagnostico } from "../censo/diagnostico";
import type { FilaCenso, ProgramarCirugia } from "../censo/fila";
import { pasaDelUmbral, UMBRAL_ANTIGUEDAD_FABRICA } from "../censo/antiguedad";
import {
  rutaProgramar,
  textoFaltante,
  textoQuienPidio,
  type RenglonProgramacion,
} from "../censo/programacion";
import { paredEnZona } from "../fechas";

type Fila = Pick<
  FilaCenso,
  "estancia_id" | "cama" | "cama_ajena" | "espera_cama" | "diagnostico" | "programar" | "cirugia"
> & { paciente: Pick<FilaCenso["paciente"], "nombre"> };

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
  if (condicionProgramar(p).condicion !== "listo") return null;
  if (p.condicion !== "listo") return ahora;
  const ultimo = (p.historial ?? [])
    .filter((e) => !e.deshecho && (e.tipo === "nace" || e.tipo === "listo"))
    .map((e) => e.creado_en)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return ultimo ?? p.desde;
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
  /** Ya contestó «Sí, completo y apto». */
  confirmado: boolean;
  listoDesde: string;
  /** Días de calendario que lleva listo (0 = quedó listo hoy). */
  dias: number;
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
      confirmado: Boolean(p.confirmado_en),
      listoDesde: desde,
      dias: Math.max(0, diasEntre(fechaDelDia(new Date(desde), zona), hoy)),
    });
  }
  return out.sort(
    (a, b) =>
      Date.parse(a.listoDesde) - Date.parse(b.listoDesde) || a.nombre.localeCompare(b.nombre, "es"),
  );
}

/**
 * Lo que le falta a un «Programar» para quedar listo, en las palabras de la lista «Les falta algo»:
 * los faltantes pedidos (su etiqueta o lo escrito en «Otro») y los motivos automáticos vivos (labs
 * vencidos…); «Más laboratorios» ya dice lo de «Faltan laboratorios actualizados». Sin repetir.
 */
export function faltaParaProgramar(
  p: Pick<ProgramarCirugia, "faltantes" | "motivos" | "ahora">,
): string[] {
  const motivos = (p.ahora?.motivos ?? p.motivos ?? []).filter(
    (m) =>
      !(
        m === "Faltan laboratorios actualizados" &&
        p.faltantes.some((x) => x.faltante === "mas_laboratorios")
      ),
  );
  return [...new Set([...p.faltantes.map(textoFaltante), ...motivos])];
}

/**
 * «Les falta algo» (programación condicionada, mudada del tablero del jefe a Resumen de piso; punto
 * 31 del 2 dic): los «Programar cirugía» abiertos, sin fecha, que HOY no están listos con la MISMA
 * regla viva de «Listos para programar» (`condicionProgramar`). Entre las dos secciones está todo lo
 * que espera fecha: ninguno sale en las dos ni se pierde.
 *
 * Por renglón, lo mismo que decía la tarjeta del jefe (app.programacion_servicio, 0156), armado con
 * lo que el censo ya trae al personal:
 *  - qué falta: los faltantes pedidos (su etiqueta o lo escrito en «Otro») y los motivos automáticos
 *    vivos (labs vencidos…); «Más laboratorios» ya dice lo de «Faltan laboratorios actualizados»;
 *  - quién lo pidió: el último condicionamiento manual (no deshecho) desde el último «listo»; si no,
 *    el «(pidió …)» del faltante;
 *  - desde cuándo: el primer condicionamiento (no deshecho) desde el último «nace»/«listo»; si solo
 *    lo sabe la lectura (vencieron los labs y aún no corre la sincronización), desde ahora;
 *  - alerta (naranja): algún faltante pasa del umbral de pendientes antiguos del servicio.
 * Del que más lleva condicionado al más reciente.
 */
export function lesFaltaAlgo(
  filas: readonly Fila[],
  ahora: string,
  umbralHoras: number = UMBRAL_ANTIGUEDAD_FABRICA,
): RenglonProgramacion[] {
  const out: RenglonProgramacion[] = [];
  for (const f of filas) {
    const p = f.programar;
    if (!p || tieneFechaQuirurgica(f) || condicionProgramar(p).condicion === "listo") continue;
    const vivos = (p.historial ?? []).filter((e) => !e.deshecho);
    const ultimoListo = vivos
      .filter((e) => e.tipo === "nace" || e.tipo === "listo")
      .map((e) => Date.parse(e.creado_en))
      .reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
    const condicionamientos = vivos
      .filter((e) => e.tipo === "condicionado" && Date.parse(e.creado_en) >= ultimoListo)
      .sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en));
    const manual = [...condicionamientos].reverse().find((e) => e.origen === "manual");
    const pidioFaltante = p.faltantes
      .map((x) => x.descripcion?.match(/\(pidió ([^)]*)\)$/)?.[1] ?? null)
      .find(Boolean);
    const partes = faltaParaProgramar(p);
    out.push({
      pendienteId: p.pendiente_id,
      estanciaId: f.estancia_id,
      cama: f.cama,
      camaAjena: Boolean(f.cama_ajena),
      nombre: f.paciente.nombre,
      diagnostico: formatoDiagnostico(f.diagnostico),
      nacioEn: p.desde,
      desde: condicionamientos[0]?.creado_en ?? ahora,
      falta: partes.join(" · ") || "Lo que se pidió",
      pidio: manual?.pidio
        ? textoQuienPidio(manual.pidio, manual.pidio_otro)
        : (pidioFaltante ?? null),
      faltanteEnAlerta: p.faltantes.some((x) => pasaDelUmbral(x.creado_en, umbralHoras, ahora)),
      confirmado: false,
      ruta: rutaProgramar({ estancia_id: f.estancia_id, pendiente_id: p.pendiente_id }),
    });
  }
  return out.sort(
    (a, b) =>
      Date.parse(a.desde) - Date.parse(b.desde) ||
      Date.parse(a.nacioEn) - Date.parse(b.nacioEn) ||
      a.pendienteId.localeCompare(b.pendienteId),
  );
}

export interface ProgramadoDelDia {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  procedimiento: string | null;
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
  pacientes: ProgramadoDelDia[];
}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
const diaMes = (fecha: string) =>
  `${Number(fecha.slice(8, 10))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`;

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
      procedimiento: f.cirugia!.procedimiento,
    });
    porFecha.set(fecha, lista);
  }
  const dias = [...porFecha.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, pacientes]): DiaProgramado => {
      const d = diasEntre(hoy, fecha);
      const [etiqueta, sub] =
        d < 0
          ? ["Pendiente", `${DIAS_CORTOS[diaSemana(fecha)]} ${diaMes(fecha)}`]
          : d === 0
            ? ["Hoy", "por operar"]
            : d === 1
              ? ["Mañana", `${DIAS_CORTOS[diaSemana(fecha)]} ${Number(fecha.slice(8, 10))}`]
              : [DIAS[diaSemana(fecha)], diaMes(fecha)];
      return {
        fecha,
        etiqueta,
        sub,
        remiteAManana: d === 1,
        pacientes: [...pacientes].sort(
          (a, b) =>
            (a.cama ?? "~").localeCompare(b.cama ?? "~", "es", { numeric: true }) ||
            a.nombre.localeCompare(b.nombre, "es"),
        ),
      };
    });
  return { total: dias.reduce((n, d) => n + d.pacientes.length, 0), dias };
}
