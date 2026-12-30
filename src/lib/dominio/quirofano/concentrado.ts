/**
 * Concentrado de solicitudes de cirugía de la jefatura (E4D; maqueta aprobada
 * docs/maquetas/quirofano-solicitudes-concentrado.html). Lógica sin pantalla: filtros (médico de
 * base, estado, patología CIE-10, RT, EG, protocolo, buscador), orden, médicos con conteo,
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

/** Quién la cerró: el médico que la mandó, la jefatura (la quitó), el quirófano (cancelada) o la urgencia en que ya se operó. */
export type CerradaPor = "medico" | "jefatura" | "quirofano" | "urgencia";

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

/** Lo de los estudios de una solicitud viva (1416). */
export interface EstudiosSolicitud {
  /** Los que pidieron de nuevo al suspenderla y siguen sin llegar. */
  faltan: PuntoProtocolo[];
  /** Quién puso la fecha que tiene cada uno, si no fue quien la mandó. */
  por: Partial<Record<PuntoProtocolo, { nombre: string; en: string }>>;
  /** Ya internado: sus estudios se leen de Piso (null si allá aún no hay ese dato). */
  piso: ({ cama: string | null } & Record<PuntoProtocolo, string | null>) | null;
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
  /** De contacto, 10 dígitos (1490); vacío en las solicitudes de antes. */
  telefonos: string[];
  /** Del médico para la jefatura; vacías si no escribió nada. */
  observaciones: string;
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
  /** Días hábiles. */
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
  /** La prioridad que puso el médico al solicitar. */
  prioritaria: boolean;
  /** Cuándo la marcó la jefatura como prioritaria; null, sin marcar. */
  prioritariaEn: string | null;
  ruta: "ambulatoria" | "con_ingreso";
  protocolo: Record<PuntoProtocolo, { fecha: string; vence: string }>;
  /** null en las cerradas. */
  estudios: EstudiosSolicitud | null;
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

/** La marcó la jefatura y sigue viva: va primero en consulta externa (1495). */
export const esPrioritaria = (s: Pick<SolicitudServicio, "estado" | "prioritariaEn">) =>
  esActiva(s) && s.prioritariaEn !== null;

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

/** "" = todos. Una solicitud puede estar en más de uno: un estudio vencido y otro por vencer. */
export type FiltroProtocolo = "" | "por_vencer" | "vencido" | "incompleto";

export const OPCIONES_PROTOCOLO: readonly {
  valor: Exclude<FiltroProtocolo, "">;
  etiqueta: string;
}[] = [
  { valor: "por_vencer", etiqueta: "Por vencer" },
  { valor: "vencido", etiqueta: "Vencido" },
  { valor: "incompleto", etiqueta: "Incompleto" },
];

export interface Filtros {
  /** Id del médico; null = todos. */
  medico: string | null;
  estado: FiltroEstado;
  /** «g:M16» (la categoría completa) o «c:M16.1» (un código); "" = todas. */
  patologia: string;
  rt: boolean;
  eg: boolean;
  /** Cómo está el protocolo; "" = todos. */
  protocolo: FiltroProtocolo;
  /** Solo las que marcó la jefatura. */
  prioritarias: boolean;
  q: string;
}

export const FILTROS_VACIOS: Filtros = {
  medico: null,
  estado: "todas",
  patologia: "",
  rt: false,
  eg: false,
  protocolo: "",
  prioritarias: false,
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
    Number(!!f.protocolo) +
    Number(f.prioritarias)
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

/**
 * Por vencer: alguno vence en 30 días o menos. Vencido: alguno ya venció, o vence antes de su
 * cirugía. Incompleto: falta uno, porque lo pidieron de nuevo al suspenderla o porque, ya internado,
 * en Piso no hay uno vigente. Cerrada u operada: ninguno.
 */
export function coincideProtocolo(
  s: SolicitudServicio,
  filtro: FiltroProtocolo,
  hoy: string,
): boolean {
  if (!filtro) return true;
  const { puntos } = protocoloDe(s, hoy);
  if (filtro === "por_vencer") return puntos.some((p) => p.estado === "por_vencer");
  if (filtro === "vencido") return puntos.some((p) => p.estado === "vencido" && !p.falta);
  const piso = esActiva(s) ? s.estudios?.piso : null;
  return puntos.some((p) => p.falta || (!!piso && !piso[p.punto]));
}

/** Los filtros, salvo los que se piden omitir (para contar en los selectores). */
export function pasaFiltros(
  s: SolicitudServicio,
  f: Filtros,
  hoy: string,
  omitir: { medico?: boolean; patologia?: boolean; protocolo?: boolean } = {},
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
  if (!omitir.protocolo && !coincideProtocolo(s, f.protocolo, hoy)) return false;
  if (f.prioritarias && !esPrioritaria(s)) return false;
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

/** Después de las que marcó la jefatura: RT y prolongadas primero; luego EG; luego sin incapacidad (como la cola del tablero). */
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
          Number(esPrioritaria(b)) - Number(esPrioritaria(a)) ||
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

// ── Médicos (selector) ──────────────────────────────────────────────────────────────────────────

/** Un médico de base del servicio, activo o no (`leerMedicosDeBase`). */
export interface MedicoDeBase {
  id: string;
  nombre: string;
  matricula: string | null;
  activo: boolean;
}

export interface OpcionMedico {
  id: string;
  /** Lo que dice la opción: «Mis solicitudes», o el nombre completo sin el título. */
  etiqueta: string;
  mia: boolean;
  /** Cuántas tiene con los demás filtros puestos. */
  n: number;
}

const TITULO = /^(dra?\.|doctora?)\s+/i;

/** Sin «Dr.»: así, al teclear en el selector, se llega por el nombre. */
const sinTitulo = (nombre: string) => nombre.trim().replace(TITULO, "") || "Sin nombre";

/** Los textos que salen más de una vez (sin contar acentos ni mayúsculas). */
function repetidos(textos: readonly string[]): (t: string) => boolean {
  const veces = new Map<string, number>();
  for (const t of textos) veces.set(normalizar(t), (veces.get(normalizar(t)) ?? 0) + 1);
  return (t) => (veces.get(normalizar(t)) ?? 0) > 1;
}

/**
 * Una opción por médico de base activo, aunque no haya mandado nada, y por quien ya mandó algo
 * aunque hoy esté de baja; quien mira va primero («Mis solicitudes»). El `elegido` se queda aunque
 * ya no salga en ninguna lista (se borró la búsqueda que lo trajo, se dio de baja): si no, el
 * filtro seguiría puesto sin decir de quién. Los del mismo nombre llevan la matrícula y, si no
 * alcanza, un número.
 */
export function opcionesMedico({
  medicos,
  todas,
  visibles,
  yo,
  elegido = null,
}: {
  medicos: readonly MedicoDeBase[];
  todas: readonly SolicitudServicio[];
  /** Las que pasan los demás filtros (para contar). */
  visibles: readonly SolicitudServicio[];
  yo: { id: string | null };
  elegido?: { id: string; nombre: string } | null;
}): OpcionMedico[] {
  const nombres = new Map<string, string>();
  const mias = new Set<string>(yo.id ? [yo.id] : []);
  for (const m of medicos) if (m.activo) nombres.set(m.id, m.nombre);
  for (const s of todas) {
    if (s.mia) mias.add(s.medicoId);
    if (!nombres.has(s.medicoId)) nombres.set(s.medicoId, s.medico);
  }
  if (elegido && !nombres.has(elegido.id)) nombres.set(elegido.id, elegido.nombre);
  for (const id of mias) nombres.delete(id);

  const cuenta = new Map<string, number>();
  for (const s of visibles) cuenta.set(s.medicoId, (cuenta.get(s.medicoId) ?? 0) + 1);

  const matricula = new Map(medicos.map((m) => [m.id, m.matricula]));
  let otros = [...nombres]
    .map(([id, nombre]) => ({ id, etiqueta: sinTitulo(nombre) }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es") || (a.id < b.id ? -1 : 1));
  const mismoNombre = repetidos(otros.map((o) => o.etiqueta));
  otros = otros.map((o) => {
    const m = mismoNombre(o.etiqueta) ? matricula.get(o.id) : null;
    return m ? { ...o, etiqueta: `${o.etiqueta}, matrícula ${m}` } : o;
  });
  const siguenIguales = repetidos(otros.map((o) => o.etiqueta));
  const numero = new Map<string, number>();
  otros = otros.map((o) => {
    if (!siguenIguales(o.etiqueta)) return o;
    const clave = normalizar(o.etiqueta);
    numero.set(clave, (numero.get(clave) ?? 0) + 1);
    return { ...o, etiqueta: `${o.etiqueta}, ${numero.get(clave)}` };
  });
  return [
    ...[...mias].map((id) => ({ id, etiqueta: "Mis solicitudes", mia: true })),
    ...otros.map((o) => ({ ...o, mia: false })),
  ].map((o) => ({ ...o, n: cuenta.get(o.id) ?? 0 }));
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
  /** La suspendieron por este: falta el nuevo, aunque el de antes siga vigente. */
  falta: boolean;
}

export interface ProtocoloVisto {
  puntos: PuntoVisto[];
  /** El que vence primero. */
  primero: PuntoVisto;
}

/**
 * Cada punto con las vigencias del servicio (el vencimiento llega de la base). Un estudio vale hasta
 * el día anterior a su vencimiento (vigencias.ts). Programada: lo que vence el día de la cirugía o
 * antes cuenta como vencido «antes de la cirugía». Lo que falta de nuevo cuenta como vencido.
 * Cerrada u operada, o ya internada (se lee de Piso): no aplica.
 */
export function protocoloDe(s: SolicitudServicio, hoy: string): ProtocoloVisto {
  const { protocolo } = s;
  const activa = esActiva(s) && !s.estudios?.piso;
  const cirugia = s.estado === "programada" ? s.fechaCirugia : null;
  const puntos = PUNTOS_PROTOCOLO.map((punto): PuntoVisto => {
    const { fecha, vence } = protocolo[punto];
    const dias = diasEntre(hoy, vence);
    const falta = activa && !!s.estudios?.faltan.includes(punto);
    const antes = !falta && !!cirugia && vence <= cirugia && dias > 0;
    const estado: EstadoPunto = !activa
      ? "no_aplica"
      : falta || dias <= 0 || antes
        ? "vencido"
        : dias <= AVISO_VENCE_DIAS
          ? "por_vencer"
          : "vigente";
    return { punto, fecha, vence, estado, antesDeLaCirugia: antes, falta };
  });
  const primero = puntos.reduce((a, b) => (b.vence < a.vence ? b : a));
  return {
    puntos,
    primero,
  };
}

/** «Internado · cama 208». */
export const textoInternado = ({ cama }: { cama: string | null }) =>
  cama ? `Internado · cama ${cama}` : "Internado";

/** La línea bajo las píldoras del protocolo en la tabla. */
export function lineaProtocolo(
  p: ProtocoloVisto,
  s: Pick<SolicitudServicio, "estado" | "estudios">,
): {
  texto: string;
  tono: "normal" | "naranja" | "rojo";
} {
  if (!esActiva(s)) return { texto: "No aplica", tono: "normal" };
  if (s.estudios?.piso) return { texto: textoInternado(s.estudios.piso), tono: "normal" };
  const faltan = p.puntos.filter((x) => x.falta);
  if (faltan.length)
    return {
      texto: `Falta ${faltan.map((x) => CORTO_PUNTO[x.punto]).join(" y ")}`,
      tono: "rojo",
    };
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
  if (x.falta) return `${base} · falta el nuevo`;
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
