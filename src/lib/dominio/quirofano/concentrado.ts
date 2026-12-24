/**
 * Concentrado de solicitudes de cirugía de la jefatura (E4D; maqueta aprobada
 * docs/maquetas/quirofano-solicitudes-concentrado.html). Lógica sin pantalla: filtros (médico de
 * base, estado, patología CIE-10, RT, EG, vigencia por vencer, buscador), orden, chips con conteo,
 * catálogo de patologías agrupado por la categoría de tres caracteres, línea de resumen y el
 * protocolo con las vigencias del servicio.
 *
 * Las cuentas que dependen de la unidad (días hábiles con festivos, semáforo, días de incapacidad y
 * «prolongada», vencimiento de cada punto) llegan hechas de la base (`app.concentrado_solicitudes`,
 * 1298), la misma lectura de la que saldrá la estadística. Aquí solo se filtra, se ordena y se
 * decide cómo se ve.
 */

import { diasEntre, fechaCorta, fechaDiaMes } from "./dia";
import type { TipoIncapacidad } from "./incapacidad";
import type { EstadoMaterial } from "./tipos";
import { AVISO_VENCE_DIAS, NOMBRE_PUNTO, PUNTOS_PROTOCOLO, type PuntoProtocolo } from "./vigencias";

/** Estado final derivado de una solicitud (lo decide la base). */
export type EstadoConcentrado =
  "en_cola" | "programada" | "suspendida" | "operada" | "retirada" | "cancelada";

/** Quién la cerró: el médico que la mandó, la jefatura (la quitó) o el quirófano (cancelada). */
export type CerradaPor = "medico" | "jefatura" | "quirofano";

export interface EventoSolicitud {
  en: string;
  tipo:
    | "solicitada"
    | "programada"
    | "desprogramada"
    | "suspendida"
    | "cancelada"
    | "operada"
    | "retirada"
    | "quitada";
  texto: string | null;
  por: string | null;
  /** Solo «programada»: el día, turno e inicio que se le dieron. */
  fecha?: string | null;
  turno?: string | null;
  inicio?: string | null;
}

/** Un renglón del concentrado (`app.solicitudes_servicio_detalle`, en camelCase). */
export interface SolicitudServicio {
  solicitudId: string;
  cirugiaId: string;
  version: number;
  pacienteId: string;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string;
  estado: EstadoConcentrado;
  cerradaPor: CerradaPor | null;
  motivo: string | null;
  queFalta: string | null;
  medicoId: string;
  medico: string;
  mia: boolean;
  cirujano: string | null;
  enviadaEl: string;
  enviadaEn: string;
  programadaEl: string | null;
  fechaCirugia: string | null;
  turno: string | null;
  inicio: string | null;
  propuesta: boolean;
  sala: string | null;
  operadaEl: string | null;
  suspendidaEl: string | null;
  cerradaEl: string | null;
  espera: number;
  esperaCorre: boolean;
  semaforo: "verde" | "naranja" | "rojo" | null;
  incapacidad: { tipo: TipoIncapacidad; inicio: string; dias: number; prolongada: boolean } | null;
  diagnosticoCie10: string;
  /** Lo que se muestra junto al código: el complemento o, sin él, el nombre del catálogo. */
  diagnostico: string;
  /** El complemento del médico tal cual (vacío si no escribió). */
  diagnosticoComplemento: string;
  diagnosticoCatalogo: string;
  diagnosticoGrupo: string;
  diagnosticoGrupoTexto: string;
  procedimientoCie9: string;
  procedimiento: string;
  procedimientoComplemento: string;
  procedimientoCatalogo: string;
  prioritaria: boolean;
  ruta: "ambulatoria" | "con_ingreso";
  protocolo: Record<PuntoProtocolo, { fecha: string; vence: string }>;
  archivos: number;
  requiereMaterial: boolean;
  material: { nombre: string; estado: EstadoMaterial } | null;
  sangre: { paquetes: number; tipo: string } | null;
  vecesSuspendida: number;
  historial: EventoSolicitud[];
}

/** Lo que manda la base de una vez (1298): las cerradas llegan por tramos de 3 meses. */
export interface TramoConcentrado {
  /** Primer día de cierre incluido («AAAA-MM-DD»). */
  desde: string;
  /** Meses de cerradas que ya se muestran con este tramo. */
  meses: number;
  /** Cuántas cerradas quedan más atrás, sin cargar. */
  anteriores: number;
  solicitudes: SolicitudServicio[];
}

/** Las que siguen vivas (sin cerrarse). */
export const ACTIVAS: readonly EstadoConcentrado[] = ["en_cola", "programada", "suspendida"];

export const esActiva = (s: Pick<SolicitudServicio, "estado">) => ACTIVAS.includes(s.estado);

export const ETIQUETA_ESTADO: Record<EstadoConcentrado, string> = {
  en_cola: "En cola",
  programada: "Programada",
  suspendida: "Suspendida",
  operada: "Operada",
  retirada: "Retirada",
  cancelada: "Cancelada",
};

/** Motivos de un toque de la jefatura para «Quitar de la cola» (maqueta); «Otro» abre el campo. */
export const MOTIVOS_QUITAR = [
  "Ya no requiere cirugía",
  "Se operó en otra unidad",
  "Paciente no localizable",
  "Solicitud duplicada",
] as const;

// ── Filtros ─────────────────────────────────────────────────────────────────────────────────────

/** Estado del filtro: uno, todos, o «sin fecha» (en cola y suspendidas). */
export type FiltroEstado = "todas" | "sin_fecha" | EstadoConcentrado;

export const OPCIONES_ESTADO: readonly { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: "todas", etiqueta: "Todos los estados" },
  { valor: "sin_fecha", etiqueta: "Sin fecha (en cola y suspendidas)" },
  { valor: "en_cola", etiqueta: "En cola" },
  { valor: "programada", etiqueta: "Programadas" },
  { valor: "suspendida", etiqueta: "Suspendidas" },
  { valor: "operada", etiqueta: "Operadas" },
  { valor: "retirada", etiqueta: "Retiradas por el médico" },
  { valor: "cancelada", etiqueta: "Canceladas" },
];

export interface Filtros {
  /** Id del médico; null = todos. */
  medico: string | null;
  estado: FiltroEstado;
  /** «g:M16» (la categoría completa) o «c:M16.1» (un código); "" = todas. */
  patologia: string;
  rt: boolean;
  eg: boolean;
  /** Protocolo vencido o que vence en 30 días o menos. */
  vence: boolean;
  q: string;
}

export const FILTROS_VACIOS: Filtros = {
  medico: null,
  estado: "todas",
  patologia: "",
  rt: false,
  eg: false,
  vence: false,
  q: "",
};

/** Cuántos filtros hay puestos (el buscador no cuenta: tiene su propia ✕). */
export function filtrosActivos(f: Filtros): number {
  return (
    Number(f.medico !== null) +
    Number(f.estado !== "todas") +
    Number(!!f.patologia) +
    Number(f.rt) +
    Number(f.eg) +
    Number(f.vence)
  );
}

/** Minúsculas y sin acentos. */
export function normalizar(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function coincideBusqueda(s: SolicitudServicio, texto: string): boolean {
  const q = normalizar(texto);
  if (!q) return true;
  const digitos = q.replace(/\D/g, "");
  if (digitos.length >= 3 && s.nss.includes(digitos)) return true;
  if (normalizar(s.paciente).includes(q) || normalizar(s.agregado).includes(q)) return true;
  const clinico = normalizar(
    [
      s.diagnosticoCie10,
      s.diagnostico,
      s.diagnosticoCatalogo,
      s.procedimientoCie9,
      s.procedimiento,
      s.procedimientoCatalogo,
    ].join(" "),
  );
  return q.split(/\s+/).every((p) => clinico.includes(p));
}

/** Desde cuántos caracteres se busca también en las cerradas que no se han cargado. */
export const MINIMO_BUSCAR_ANTERIORES = 3;

/** Junta dos listas sin repetir; si una solicitud está en las dos, vale la de la primera. */
export function unirSolicitudes(
  primera: readonly SolicitudServicio[],
  segunda: readonly SolicitudServicio[],
): SolicitudServicio[] {
  const ya = new Set(primera.map((s) => s.solicitudId));
  return [...primera, ...segunda.filter((s) => !ya.has(s.solicitudId))];
}

export function coincidePatologia(s: SolicitudServicio, patologia: string): boolean {
  if (!patologia) return true;
  if (patologia.startsWith("g:")) return s.diagnosticoGrupo === patologia.slice(2);
  return s.diagnosticoCie10 === patologia.slice(2);
}

/** Los filtros, salvo los que se piden omitir (para contar en los chips y en el selector). */
export function pasaFiltros(
  s: SolicitudServicio,
  f: Filtros,
  hoy: string,
  omitir: { medico?: boolean; patologia?: boolean } = {},
): boolean {
  if (!omitir.patologia && !coincidePatologia(s, f.patologia)) return false;
  if (!omitir.medico && f.medico !== null && s.medicoId !== f.medico) return false;
  if (f.estado === "sin_fecha") {
    if (s.estado !== "en_cola" && s.estado !== "suspendida") return false;
  } else if (f.estado !== "todas" && s.estado !== f.estado) return false;
  if (f.rt || f.eg) {
    const t = s.incapacidad?.tipo;
    if (!t || !((f.rt && t === "RT") || (f.eg && t === "EG"))) return false;
  }
  if (f.vence && !protocoloDe(s, hoy).alerta) return false;
  return coincideBusqueda(s, f.q);
}

// ── Orden ───────────────────────────────────────────────────────────────────────────────────────

export type ClaveOrden = "espera" | "incapacidad" | "fecha" | "sugerido";

export interface Orden {
  clave: ClaveOrden;
  /** -1: mayor primero; 1: menor primero. */
  dir: 1 | -1;
}

export const ORDEN_INICIAL: Orden = { clave: "espera", dir: -1 };

export const OPCIONES_ORDEN: readonly { orden: Orden; etiqueta: string }[] = [
  { orden: { clave: "espera", dir: -1 }, etiqueta: "Más espera primero" },
  { orden: { clave: "espera", dir: 1 }, etiqueta: "Menos espera primero" },
  { orden: { clave: "incapacidad", dir: -1 }, etiqueta: "Más días de incapacidad" },
  { orden: { clave: "fecha", dir: -1 }, etiqueta: "Solicitud más reciente" },
  { orden: { clave: "fecha", dir: 1 }, etiqueta: "Solicitud más antigua" },
  { orden: { clave: "sugerido", dir: -1 }, etiqueta: "Sugerido: RT y prolongadas, luego EG" },
];

export const claveDeOrden = (o: Orden) => `${o.clave}|${o.dir}`;

export function ordenDeClave(v: string): Orden {
  return OPCIONES_ORDEN.find((x) => claveDeOrden(x.orden) === v)?.orden ?? ORDEN_INICIAL;
}

/** Tocar el encabezado de una columna: la misma columna invierte; otra empieza en mayor primero. */
export function alternarOrden(actual: Orden, clave: "espera" | "incapacidad"): Orden {
  return actual.clave === clave ? { clave, dir: actual.dir === 1 ? -1 : 1 } : { clave, dir: -1 };
}

/** RT y prolongadas primero; luego EG; luego sin incapacidad (como la cola del tablero). */
function grupoSugerido(s: SolicitudServicio): number {
  if (!s.incapacidad) return 2;
  return s.incapacidad.tipo === "RT" || s.incapacidad.prolongada ? 0 : 1;
}

/** Vivas arriba (si no se filtra por estado), luego operadas, luego cerradas. */
function bloqueDeEstado(s: SolicitudServicio): number {
  return esActiva(s) ? 0 : s.estado === "operada" ? 1 : 2;
}

export function ordenar(
  lista: readonly SolicitudServicio[],
  orden: Orden,
  estado: FiltroEstado,
): SolicitudServicio[] {
  const d = orden.dir;
  const cmp = (a: SolicitudServicio, b: SolicitudServicio): number => {
    switch (orden.clave) {
      case "espera":
        return (a.espera - b.espera) * d;
      case "incapacidad":
        return ((a.incapacidad?.dias ?? -1) - (b.incapacidad?.dias ?? -1)) * d;
      case "fecha":
        return (
          (a.enviadaEn < b.enviadaEn ? -1 : a.enviadaEn > b.enviadaEn ? 1 : 0) * d ||
          (a.enviadaEl < b.enviadaEl ? -1 : a.enviadaEl > b.enviadaEl ? 1 : 0) * d
        );
      case "sugerido":
        return (
          grupoSugerido(a) - grupoSugerido(b) ||
          Number(b.prioritaria) - Number(a.prioritaria) ||
          b.espera - a.espera
        );
    }
  };
  return [...lista].sort(
    (a, b) =>
      (estado === "todas" ? bloqueDeEstado(a) - bloqueDeEstado(b) : 0) ||
      cmp(a, b) ||
      a.paciente.localeCompare(b.paciente, "es"),
  );
}

// ── Médicos (chips) ─────────────────────────────────────────────────────────────────────────────

export interface ChipMedico {
  id: string;
  /** Lo que dice el chip («Mis solicitudes» o el apellido). */
  etiqueta: string;
  /** El nombre completo (burbuja y etiqueta activa). */
  nombre: string;
  mia: boolean;
  n: number;
}

const TITULO = /^(dra?\.|doctora?)\s+/i;

/** «Dra. Ficticia Benítez» → «Benítez»: la última palabra del nombre, sin el título. */
export function apellidoCorto(nombre: string): string {
  const limpio = nombre.trim().replace(TITULO, "");
  const partes = limpio.split(/\s+/);
  return partes[partes.length - 1] || limpio;
}

/**
 * Un chip por médico que ha mandado solicitudes; el de quien mira primero («Mis solicitudes»),
 * aunque no tenga ninguna. Si dos se llamarían igual, el chip lleva el nombre sin el título.
 */
export function chipsMedicos(
  todas: readonly SolicitudServicio[],
  visibles: readonly SolicitudServicio[],
  yo: { id: string | null; nombre: string },
): ChipMedico[] {
  const medicos = new Map<string, { nombre: string; mia: boolean }>();
  if (yo.id) medicos.set(yo.id, { nombre: yo.nombre, mia: true });
  for (const s of todas)
    if (!medicos.has(s.medicoId)) medicos.set(s.medicoId, { nombre: s.medico, mia: s.mia });
  const cortos = [...medicos.values()].map((m) => apellidoCorto(m.nombre));
  const repetido = (c: string) => cortos.filter((x) => x === c).length > 1;
  return [...medicos.entries()]
    .map(([id, m]) => {
      const corto = apellidoCorto(m.nombre);
      return {
        id,
        nombre: m.nombre,
        mia: m.mia,
        etiqueta: m.mia
          ? "Mis solicitudes"
          : repetido(corto)
            ? m.nombre.replace(TITULO, "")
            : corto,
        n: visibles.filter((s) => s.medicoId === id).length,
      };
    })
    .sort((a, b) => Number(b.mia) - Number(a.mia) || a.etiqueta.localeCompare(b.etiqueta, "es"));
}

// ── Patología ───────────────────────────────────────────────────────────────────────────────────

export interface CodigoPatologia {
  codigo: string;
  texto: string;
}

export interface GrupoPatologia {
  grupo: string;
  nombre: string;
  codigos: CodigoPatologia[];
}

/** El texto del catálogo DGIS viene en mayúsculas: se ve en oración. */
export function enOracion(texto: string): string {
  const t = texto.trim();
  if (!t || t !== t.toUpperCase()) return t;
  const bajo = t.toLowerCase();
  return bajo.charAt(0).toUpperCase() + bajo.slice(1);
}

/** Los diagnósticos presentes, por categoría de tres caracteres (orden de código). */
export function catalogoPatologias(lista: readonly SolicitudServicio[]): GrupoPatologia[] {
  const codigos = new Map<string, { texto: string; grupo: string; grupoTexto: string }>();
  for (const s of lista) {
    if (!s.diagnosticoCie10 || codigos.has(s.diagnosticoCie10)) continue;
    codigos.set(s.diagnosticoCie10, {
      texto: enOracion(s.diagnosticoCatalogo || s.diagnostico),
      grupo: s.diagnosticoGrupo || s.diagnosticoCie10.slice(0, 3),
      grupoTexto: s.diagnosticoGrupoTexto,
    });
  }
  const grupos = new Map<string, GrupoPatologia>();
  for (const [codigo, c] of [...codigos].sort(([a], [b]) => a.localeCompare(b))) {
    const g = grupos.get(c.grupo) ?? {
      grupo: c.grupo,
      nombre: enOracion(c.grupoTexto) || c.texto,
      codigos: [],
    };
    g.codigos.push({ codigo, texto: c.texto });
    grupos.set(c.grupo, g);
  }
  return [...grupos.values()].sort((a, b) => a.grupo.localeCompare(b.grupo));
}

/** Lo que coincide con lo escrito (código o texto, sin acentos): el grupo entero o sus códigos. */
export function buscarPatologias(cat: readonly GrupoPatologia[], texto: string): GrupoPatologia[] {
  const q = normalizar(texto);
  if (!q) return [...cat];
  const tiene = (t: string) => normalizar(t).includes(q);
  return cat.flatMap((g) => {
    if (tiene(g.grupo) || tiene(g.nombre)) return [g];
    const codigos = g.codigos.filter((c) => tiene(c.codigo) || tiene(c.texto));
    return codigos.length ? [{ ...g, codigos }] : [];
  });
}

/** «M16 · Coxartrosis» o «M16.1 · Otras coxartrosis primarias» del valor del filtro. */
export function nombrePatologia(cat: readonly GrupoPatologia[], valor: string): string {
  if (!valor) return "";
  const codigo = valor.slice(2);
  if (valor.startsWith("g:")) {
    const g = cat.find((x) => x.grupo === codigo);
    return g ? `${g.grupo} · ${g.nombre}` : codigo;
  }
  for (const g of cat) {
    const c = g.codigos.find((x) => x.codigo === codigo);
    if (c) return `${c.codigo} · ${c.texto}`;
  }
  return codigo;
}

// ── Resumen ─────────────────────────────────────────────────────────────────────────────────────

export interface Resumen {
  enCola: number;
  programadas: number;
  suspendidas: number;
  /** Sin fecha con `umbral` días hábiles o más. */
  largas: number;
}

/** Sobre el médico elegido (sin los demás filtros), como la maqueta. */
export function resumen(
  lista: readonly SolicitudServicio[],
  medico: string | null,
  umbral: number,
): Resumen {
  const del = lista.filter((s) => medico === null || s.medicoId === medico);
  const n = (e: EstadoConcentrado) => del.filter((s) => s.estado === e).length;
  return {
    enCola: n("en_cola"),
    programadas: n("programada"),
    suspendidas: n("suspendida"),
    largas: del.filter((s) => s.esperaCorre && s.espera >= umbral).length,
  };
}

// ── Protocolo ───────────────────────────────────────────────────────────────────────────────────

export const CORTO_PUNTO: Record<PuntoProtocolo, string> = {
  laboratorios: "Lab",
  vpo: "VPO",
  vpa: "VPA",
};

export type EstadoPunto = "vigente" | "por_vencer" | "vencido" | "no_aplica";

export interface PuntoVisto {
  punto: PuntoProtocolo;
  fecha: string;
  vence: string;
  estado: EstadoPunto;
  /** Vence el día de la cirugía programada o antes (aunque hoy siga vigente). */
  antesDeLaCirugia: boolean;
}

export interface ProtocoloVisto {
  puntos: PuntoVisto[];
  /** El que vence primero. */
  primero: PuntoVisto;
  /** Vencido o por vencer en 30 días o menos (el filtro «Vigencia por vencer»). */
  alerta: boolean;
}

/**
 * Cada punto con las vigencias del servicio (el vencimiento llega de la base). Un estudio vale hasta
 * el día anterior a su vencimiento (vigencias.ts). Programada: lo que vence el día de la cirugía o
 * antes cuenta como vencido «antes de la cirugía». Cerrada u operada: no aplica.
 */
export function protocoloDe(s: SolicitudServicio, hoy: string): ProtocoloVisto {
  const activa = esActiva(s);
  const cirugia = s.estado === "programada" ? s.fechaCirugia : null;
  const puntos = PUNTOS_PROTOCOLO.map((punto): PuntoVisto => {
    const { fecha, vence } = s.protocolo[punto];
    const dias = diasEntre(hoy, vence);
    const antes = !!cirugia && vence <= cirugia && dias > 0;
    const estado: EstadoPunto = !activa
      ? "no_aplica"
      : dias <= 0 || antes
        ? "vencido"
        : dias <= AVISO_VENCE_DIAS
          ? "por_vencer"
          : "vigente";
    return { punto, fecha, vence, estado, antesDeLaCirugia: antes };
  });
  const primero = puntos.reduce((a, b) => (b.vence < a.vence ? b : a));
  return {
    puntos,
    primero,
    alerta: puntos.some((p) => p.estado === "vencido" || p.estado === "por_vencer"),
  };
}

/** La línea bajo las píldoras del protocolo en la tabla. */
export function lineaProtocolo(
  p: ProtocoloVisto,
  activa: boolean,
): {
  texto: string;
  tono: "normal" | "naranja" | "rojo";
} {
  if (!activa) return { texto: "No aplica", tono: "normal" };
  const vencidos = p.puntos.filter((x) => x.estado === "vencido");
  if (vencidos.length) {
    const nombres = vencidos.map((x) => CORTO_PUNTO[x.punto]).join(" y ");
    const antes = vencidos.some((x) => x.antesDeLaCirugia);
    const plural = vencidos.length > 1 || vencidos[0].punto === "laboratorios";
    return {
      texto: `${nombres} ${antes ? "vence antes" : plural ? "vencidos" : "vencida"}`,
      tono: "rojo",
    };
  }
  if (p.primero.estado === "por_vencer")
    return {
      texto: `${CORTO_PUNTO[p.primero.punto]} vence ${fechaCorta(p.primero.vence).replace(/^\S+ /, "")}`,
      tono: "naranja",
    };
  return {
    texto: `Vigente al ${fechaCorta(p.primero.vence).replace(/^\S+ /, "")}`,
    tono: "normal",
  };
}

/** Burbuja de una píldora del protocolo. */
export function burbujaPunto(x: PuntoVisto): string {
  const base = `${NOMBRE_PUNTO[x.punto]} del ${fechaDiaMes(x.fecha)}`;
  if (x.estado === "vencido")
    return x.antesDeLaCirugia
      ? `${base} · vence el ${fechaDiaMes(x.vence)}, antes de la cirugía`
      : `${base} · venció el ${fechaDiaMes(x.vence)}`;
  return `${base} · vence el ${fechaDiaMes(x.vence)}`;
}

export const ETIQUETA_PUNTO: Record<EstadoPunto, string> = {
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencido: "Vencida",
  no_aplica: "—",
};
