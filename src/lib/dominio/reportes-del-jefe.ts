/**
 * Reportes del jefe (Ángel, 30-dic y 2-ene; docs/especificacion/administrativo.md): estancia prolongada, en espera de
 * cirugía y qué les falta, procedimientos del mes y suspendidas con su causa. De lo que lee `app.reportes_del_jefe` (1575)
 * salen aquí las cuatro tablas, una sola vez: la pantalla, el teléfono y el Excel dicen lo mismo. Pura y sin reloj propio.
 */
import { causaDeDemora } from "./censo/demora";
import { formatoDiagnostico } from "./censo/diagnostico";
import { ETIQUETA_ESTADO, textoBasePendiente } from "./censo/etiquetas";
import { minuscula } from "./censo/hilo";
import { estadoEfectivo } from "./censo/reglas";
import type { EstadoEstancia, LadoDiagnostico, TipoPendiente } from "./censo/tipos";
import { diasEntre, fechaCorta, fechaDiaMes, mayuscula, tituloMes } from "./quirofano/dia";
import { VENCIDO } from "./quirofano/mis-solicitudes";
import { ETIQUETA_TURNO, type TurnoQuirurgico } from "./quirofano/tipos";
import { nombresDePuntos, type PuntoProtocolo } from "./quirofano/vigencias";

/** Ángel, 2-ene: días naturales, no hábiles (Solicitudes sigue en hábiles). */
export const ESPERA_LARGA_DIAS = 20;

// ── Lo que manda la base ─────────────────────────────────────────────────────

interface Persona {
  id: string;
  paciente: string;
  nss: string | null;
  edad: number | null;
}
interface Diagnostico {
  texto: string | null;
  lado: LadoDiagnostico | null;
  descripcion?: string | null;
}
interface Material {
  requiere: boolean;
  elegido: boolean;
  estado: string;
}
export interface EnPiso extends Persona {
  cama: string | null;
  diagnostico: Diagnostico;
  ingreso: string;
  dias: number;
  medico: string | null;
  prolongada: boolean;
  espera: boolean;
  estado: EstadoEstancia;
  estado_motivo: string | null;
  prealta_hasta: string | null;
  /** Marcada, o lista para alta más tiempo del que dice Configuración (0422). */
  demorada: boolean;
  con_servicio: string | null;
  fecha_cirugia: string | null;
  pendientes: { tipo: TipoPendiente; descripcion: string | null; datos?: unknown }[];
  espera_desde?: string;
  procedimiento?: string | null;
  faltan?: { clave: string; texto: string }[] | null;
  directo?: boolean;
  grave?: boolean;
  material?: Material | null;
  suspendida?: string | null;
}
export interface DeExterna extends Persona {
  diagnostico: Diagnostico;
  procedimiento: string | null;
  espera_desde: string;
  internado: boolean;
  /** Llegó de urgencia, se suspendió y no está internado. */
  urgencia: boolean;
  cama: string | null;
  vencidos: PuntoProtocolo[];
  material: Material | null;
  suspendida: string | null;
  estudios_faltan: PuntoProtocolo[];
  incapacidad_dias: number | null;
}
export interface Hecha extends Persona {
  fecha: string;
  diagnostico: Diagnostico;
  procedimiento: string | null;
  cirujano: string | null;
  sala: string | null;
  turno: TurnoQuirurgico | null;
  urgencia: boolean;
}
export interface Suspendida extends Persona {
  fecha: string;
  procedimiento: string | null;
  cirujano: string | null;
  causa: string;
  causa_texto: string | null;
  que_falta: string | null;
  estudios_faltan: PuntoProtocolo[] | null;
  cancelada: boolean;
  nueva_fecha: string | null;
}
export interface ReportesCrudo {
  hoy: string;
  mes: string;
  prolongada_dias: number;
  servicio: string;
  piso: EnPiso[];
  externa: DeExterna[];
  hechas: Hecha[];
  suspendidas: Suspendida[];
}

// ── Lo que se enseña ─────────────────────────────────────────────────────────

export const REPORTES = ["estancia", "espera", "procedimientos", "suspendidas"] as const;
export type ClaveReporte = (typeof REPORTES)[number];
export const esReporte = (x: unknown): x is ClaveReporte =>
  (REPORTES as readonly unknown[]).includes(x);

/** Una celda: el texto de la pantalla y, si es número o fecha, su valor para el Excel. */
export interface Celda {
  texto: string;
  /** Renglón de abajo (afiliación y edad). */
  detalle?: string;
  numero?: number;
  /** AAAA-MM-DD. */
  fecha?: string;
}
export interface Renglon {
  id: string;
  /** Una por columna, en su orden. */
  celdas: Celda[];
  /** El renglón del teléfono. */
  corto: { numero: string; unidad: string; titulo: string; detalle: string; pie: string };
}
export interface Columna {
  titulo: string;
  /** No se parte en dos renglones. */
  fija?: boolean;
  /** La cifra por la que se ordena. */
  fuerte?: boolean;
}
export interface Reporte {
  clave: ClaveReporte;
  titulo: string;
  /** Lleva flechas de mes. */
  delMes: boolean;
  cuenta: number;
  /** «pacientes con más de 7 días en piso». */
  que: string;
  resumen: string | null;
  vacio: string;
  columnas: Columna[];
  renglones: Renglon[];
}
export interface ReportesDelJefe {
  hoy: string;
  /** Primer día del mes que se ve. */
  mes: string;
  servicio: string;
  reportes: Record<ClaveReporte, Reporte>;
}

const c = (texto: string | null | undefined): Celda => ({ texto: texto?.trim() ?? "" });
const dia = (fecha: string): Celda => ({ texto: mayuscula(fechaCorta(fecha)), fecha });
const cuantos = (n: number): Celda => ({ texto: String(n), numero: n });
const fija = (titulo: string): Columna => ({ titulo, fija: true });
const libre = (titulo: string): Columna => ({ titulo });
const cifra = (titulo: string): Columna => ({ titulo, fija: true, fuerte: true });
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** «0000 00 0014», como se dice en voz alta. */
const afiliacion = (nss: string) => nss.replace(/^(\d{4})(\d{2})(\d{4})$/, "$1 $2 $3");
const persona = (p: Persona): Celda => ({
  texto: p.paciente,
  detalle: [
    p.nss && afiliacion(p.nss),
    p.edad !== null && `${p.edad} ${plural(p.edad, "año", "años")}`,
  ]
    .filter(Boolean)
    .join(" · "),
});
const diagnostico = (d: Diagnostico) => formatoDiagnostico(d);

// ── Qué le falta y qué lo detiene ────────────────────────────────────────────

const FALTA_MATERIAL = "Falta material de osteosíntesis";

function delMaterial(m: Material | null | undefined): string[] {
  if (!m?.requiere || m.estado === "confirmado") return [];
  if (!m.elegido) return ["Falta elegir el material"];
  return [m.estado === "sin_existencia" ? "Material sin existencia" : FALTA_MATERIAL];
}
/** Lo que escribieron al suspenderla; si ya empieza con «Falta», tal cual. */
function loQueFalto(texto: string | null | undefined): string[] {
  const t = texto?.trim();
  return t ? [/^faltan?\b/i.test(t) ? mayuscula(t) : `Falta: ${minuscula(t)}`] : [];
}

function faltasEnPiso(p: EnPiso): string[] {
  return [
    ...(p.directo && p.grave ? ["Está grave: su cirugía se pide como urgencia"] : []),
    ...(p.faltan ?? []).map((m) => m.texto),
    ...delMaterial(p.material),
    ...loQueFalto(p.suspendida),
  ];
}
function faltasDeExterna(x: DeExterna): string[] {
  // Ya internado, sus estudios se llevan en Piso.
  const faltan = x.internado ? [] : x.estudios_faltan;
  const vencidos = x.internado ? [] : x.vencidos.filter((v) => !faltan.includes(v));
  return [
    ...(faltan.length ? [`Falta ${nombresDePuntos(faltan)}`] : []),
    ...vencidos.map((v) => VENCIDO[v]),
    ...delMaterial(x.material),
    ...loQueFalto(x.suspendida),
  ];
}
/** «Falta VPO, laboratorios vencidos». */
const enUnRenglon = (todas: string[]) =>
  [...new Set(todas)]
    .map((t, i, cosas) => {
      if (!i) return t;
      // «Falta hemoglobina, plaquetas»: no se repite «falta» en cada uno.
      const seguido = /^faltan? /i.test(t) && /^faltan? /i.test(cosas[i - 1]);
      return minuscula(seguido ? t.replace(/^faltan? /i, "") : t);
    })
    .join(", ");
const NADA = "Nada, lista para programar";

const estadoALaVista = (p: EnPiso, ahora: Date): EstadoEstancia =>
  p.demorada ? "alta_demorada" : estadoEfectivo(p.estado, p.prealta_hasta, ahora);
/** «En evolución: curaciones», como en el Censo. El motivo es del estado guardado: si se ve otro, no lleva. */
function estadoYMotivo(p: EnPiso, ahora: Date): string {
  const estado = estadoALaVista(p, ahora);
  const motivo =
    estado !== p.estado
      ? null
      : estado === "alta_demorada"
        ? causaDeDemora(p.estado_motivo)
        : p.estado_motivo?.trim();
  return motivo ? `${ETIQUETA_ESTADO[estado]}: ${minuscula(motivo)}` : ETIQUETA_ESTADO[estado];
}
/** Sin nada que falte, ¿ya se le puede dar fecha? La suspendida de quien empeoró o va de alta, no. */
const listaParaProgramar = (p: EnPiso) => Boolean(p.directo) || p.estado === "listo_para_programar";

/** La razón por la que sigue en piso, con las palabras del Censo. */
export function queLoDetiene(p: EnPiso, hoy: string, ahora: Date): string {
  const estado = estadoALaVista(p, ahora);
  if (estado === "alta_demorada") return estadoYMotivo(p, ahora);
  if (p.fecha_cirugia)
    return p.fecha_cirugia === hoy ? "Cirugía hoy" : `Cirugía el ${fechaCorta(p.fecha_cirugia)}`;
  if (p.espera) {
    const faltan = faltasEnPiso(p).map((t) =>
      t === FALTA_MATERIAL ? "Espera material de osteosíntesis" : t,
    );
    if (faltan.length) return enUnRenglon(faltan);
    if (listaParaProgramar(p)) return "Listo para programar, espera la fecha";
  }
  if (p.con_servicio) return `Con ${p.con_servicio}`;
  if (estado === "prealta" || estado === "listo_para_alta") return ETIQUETA_ESTADO[estado];
  if (p.estado_motivo?.trim()) return estadoYMotivo(p, ahora);
  return enUnRenglon(p.pendientes.map((x) => textoBasePendiente(x))) || ETIQUETA_ESTADO[estado];
}

// ── Los cuatro ───────────────────────────────────────────────────────────────

function estancia(r: ReportesCrudo, ahora: Date): Reporte {
  const de = r.piso.filter((p) => p.prolongada).sort((a, b) => b.dias - a.dias);
  const n = de.length;
  return {
    clave: "estancia",
    titulo: "Estancia prolongada",
    delMes: false,
    cuenta: n,
    que: `${plural(n, "paciente", "pacientes")} con más de ${r.prolongada_dias} días en piso`,
    resumen: null,
    vacio: `Nadie lleva más de ${r.prolongada_dias} días en piso.`,
    columnas: [
      fija("Cama"),
      libre("Paciente"),
      libre("Diagnóstico"),
      fija("Ingreso"),
      cifra("Días"),
      libre("Médico"),
      libre("Qué lo detiene"),
    ],
    renglones: de.map((p) => {
      const detiene = queLoDetiene(p, r.hoy, ahora);
      const dx = diagnostico(p.diagnostico);
      return {
        id: p.id,
        celdas: [
          c(p.cama ?? "Sin cama"),
          persona(p),
          c(dx),
          dia(p.ingreso),
          cuantos(p.dias),
          c(p.medico),
          c(detiene),
        ],
        corto: {
          numero: String(p.dias),
          unidad: plural(p.dias, "día", "días"),
          titulo: p.paciente,
          detalle: `${p.cama ? `Cama ${p.cama}` : "Sin cama"} · ${dx}`,
          pie: detiene,
        },
      };
    }),
  };
}

const enCama = (cama: string | null) => (cama ? `Piso, cama ${cama}` : "Piso, sin cama");

function espera(r: ReportesCrudo, ahora: Date): Reporte {
  const fila = (
    p: Persona & { diagnostico: Diagnostico; procedimiento?: string | null },
    donde: string,
    desde: string,
    falta: string,
    incapacidad: number | null | "piso",
  ): Renglon & { dias: number } => {
    const dias = Math.max(0, diasEntre(desde, r.hoy));
    const deIncapacidad =
      typeof incapacidad === "number"
        ? `${incapacidad} ${plural(incapacidad, "día", "días")}`
        : null;
    return {
      id: p.id,
      dias,
      celdas: [
        persona(p),
        c(diagnostico(p.diagnostico)),
        c(p.procedimiento),
        c(donde),
        dia(desde),
        cuantos(dias),
        c(falta),
        c(incapacidad === "piso" ? "" : (deIncapacidad ?? "No tiene")),
      ],
      corto: {
        numero: String(dias),
        unidad: plural(dias, "día", "días"),
        titulo: p.paciente,
        detalle: [p.procedimiento?.trim(), donde].filter(Boolean).join(" · "),
        pie: deIncapacidad ? `${falta} · Incapacidad, ${deIncapacidad}` : falta,
      },
    };
  };
  const renglones = [
    ...r.piso
      .filter((p) => p.espera)
      .map((p) =>
        fila(
          p,
          enCama(p.cama),
          p.espera_desde ?? p.ingreso,
          enUnRenglon(faltasEnPiso(p)) || (listaParaProgramar(p) ? NADA : estadoYMotivo(p, ahora)),
          "piso",
        ),
      ),
    ...r.externa.map((x) =>
      fila(
        x,
        x.internado ? enCama(x.cama) : x.urgencia ? "Urgencias" : "Consulta externa",
        x.espera_desde,
        enUnRenglon(faltasDeExterna(x)) || NADA,
        x.incapacidad_dias,
      ),
    ),
  ].sort((a, b) => b.dias - a.dias);
  const n = renglones.length;
  const largos = renglones.filter((x) => x.dias > ESPERA_LARGA_DIAS).length;
  return {
    clave: "espera",
    titulo: "En espera de cirugía",
    delMes: false,
    cuenta: n,
    que: plural(n, "paciente espera cirugía", "pacientes esperan cirugía"),
    resumen: n
      ? `${largos || "Ninguno"} ${plural(largos || 1, "lleva", "llevan")} más de ${ESPERA_LARGA_DIAS} días naturales.`
      : null,
    vacio: "Nadie espera fecha de cirugía.",
    columnas: [
      libre("Paciente"),
      libre("Diagnóstico"),
      libre("Cirugía"),
      libre("Dónde está"),
      fija("Espera desde"),
      cifra("Días naturales"),
      libre("Qué le falta"),
      fija("Incapacidad"),
    ],
    renglones: renglones.map(({ id, celdas, corto }) => ({ id, celdas, corto })),
  };
}

const mesEnFrase = (mes: string) => tituloMes(mes).split(" ")[0].toLowerCase();
/** «29» y «dic», para el renglón del teléfono. */
const delDia = (fecha: string) => {
  const [, d, m] = fechaCorta(fecha).split(" ");
  return { numero: d, unidad: m };
};

function procedimientos(r: ReportesCrudo): Reporte {
  const n = r.hechas.length;
  const urgencias = r.hechas.filter((h) => h.urgencia).length;
  const programadas = n - urgencias;
  const mes = mesEnFrase(r.mes);
  return {
    clave: "procedimientos",
    titulo: "Procedimientos del mes",
    delMes: true,
    cuenta: n,
    que: `${plural(n, "cirugía", "cirugías")} en ${mes}`,
    resumen: n
      ? `${programadas} ${plural(programadas, "programada", "programadas")} · ${urgencias} ${plural(urgencias, "urgencia", "urgencias")}`
      : null,
    vacio: `Sin cirugías cerradas en ${mes}.`,
    columnas: [
      fija("Fecha"),
      libre("Paciente"),
      libre("Diagnóstico"),
      libre("Cirugía"),
      libre("Cirujano"),
      fija("Sala"),
      fija("Turno"),
      fija("Tipo"),
    ],
    renglones: r.hechas.map((h) => {
      const tipo = h.urgencia ? "Urgencia" : "Programada";
      return {
        id: h.id,
        celdas: [
          dia(h.fecha),
          persona(h),
          c(diagnostico(h.diagnostico)),
          c(h.procedimiento),
          c(h.cirujano),
          c(h.sala),
          c(h.turno && ETIQUETA_TURNO[h.turno]),
          c(tipo),
        ],
        corto: {
          ...delDia(h.fecha),
          titulo: h.paciente,
          detalle: h.procedimiento?.trim() ?? "",
          pie: [h.cirujano, tipo].filter(Boolean).join(" · "),
        },
      };
    }),
  };
}

function suspendidas(r: ReportesCrudo): Reporte {
  const n = r.suspendidas.length;
  const veces = new Map<string, number>();
  for (const s of r.suspendidas) {
    const causa = s.causa_texto ?? s.causa;
    veces.set(causa, (veces.get(causa) ?? 0) + 1);
  }
  const max = Math.max(0, ...veces.values());
  const primeras = [...veces].filter(([, v]) => v === max).map(([k]) => k);
  const mes = mesEnFrase(r.mes);
  return {
    clave: "suspendidas",
    titulo: "Suspendidas",
    delMes: true,
    cuenta: n,
    que: `${plural(n, "suspendida", "suspendidas")} en ${mes}`,
    // Empatadas dos, se dicen las dos; con más, no hay una primera causa.
    resumen:
      n && primeras.length <= 2
        ? `Primera causa: ${primeras.join(" y ")}, ${max} de ${n}${primeras.length > 1 ? " cada una" : ""}`
        : null,
    vacio: `Sin suspendidas en ${mes}.`,
    columnas: [
      fija("Fecha"),
      libre("Paciente"),
      libre("Cirugía"),
      libre("Cirujano"),
      libre("Causa"),
      libre("Qué faltó"),
      fija("Nueva fecha"),
    ],
    renglones: r.suspendidas.map((s) => {
      const causa = s.causa_texto ?? s.causa;
      const falto = mayuscula(
        [s.estudios_faltan?.length ? nombresDePuntos(s.estudios_faltan) : null, s.que_falta?.trim()]
          .filter(Boolean)
          .join(", "),
      );
      const nueva = s.cancelada
        ? c("Cancelada")
        : s.nueva_fecha
          ? dia(s.nueva_fecha)
          : c("Sin fecha");
      const despues = nueva.fecha ? `Nueva fecha: ${fechaCorta(nueva.fecha)}` : nueva.texto;
      return {
        id: s.id,
        celdas: [
          dia(s.fecha),
          persona(s),
          c(s.procedimiento),
          c(s.cirujano),
          c(causa),
          c(falto),
          nueva,
        ],
        corto: {
          ...delDia(s.fecha),
          titulo: s.paciente,
          detalle: [s.procedimiento?.trim(), despues].filter(Boolean).join(" · "),
          pie: falto ? `${causa}: ${minuscula(falto)}` : causa,
        },
      };
    }),
  };
}

export function armarReportes(r: ReportesCrudo, ahora: Date): ReportesDelJefe {
  return {
    hoy: r.hoy,
    mes: r.mes,
    servicio: r.servicio,
    reportes: {
      estancia: estancia(r, ahora),
      espera: espera(r, ahora),
      procedimientos: procedimientos(r),
      suspendidas: suspendidas(r),
    },
  };
}

/** Las fechas que dice el Excel: el mes, o el día en que se ve cómo están. */
export const fechasDelReporte = (r: Pick<ReportesDelJefe, "hoy" | "mes">, clave: ClaveReporte) =>
  clave === "procedimientos" || clave === "suspendidas"
    ? tituloMes(r.mes)
    : `Al ${fechaDiaMes(r.hoy)} de ${r.hoy.slice(0, 4)}`;

/** «2026-12» de la dirección → primer día de ese mes; null si no lo es. */
export function mesDeLaDireccion(x: unknown): string | null {
  return typeof x === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(x) ? `${x}-01` : null;
}
/** El mes de al lado, «2026-11». */
export function mesVecino(mes: string, paso: -1 | 1): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + paso, 1)).toISOString().slice(0, 7);
}
