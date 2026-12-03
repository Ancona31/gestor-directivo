/**
 * Vistas del censo (ronda de correcciones del 2 dic, puntos 13, 16, 17, 18 y 19).
 *
 * - «Oficial»: el orden y las columnas que dicta el jefe para el servicio (0206, 0218). Nadie más
 *   la mueve y en ella nadie guarda filtros.
 * - «Mi vista»: cada persona acomoda, oculta, colapsa, ordena y filtra; se guarda por persona y
 *   servicio en la base (0290) y arranca como copia de la oficial.
 *
 * Solo es PRESENTACIÓN: filtrar quita filas de lo que ya se leyó y ordenar las acomoda; nada de
 * esto toca un dato clínico ni la vista oficial. Puro y compartido: la pantalla filtra y ordena
 * con esto y el impreso (servidor) aplica exactamente lo mismo, así que «imprimir = lo que está en
 * pantalla».
 */
import type { PacienteDelCenso } from "@/lib/datos/censo/lectura";
import { fechaMerida } from "@/lib/dominio/fechas";
import type { ValorOrdenable } from "@/componentes/ui/tabla-orden";
import { ordenarFilas } from "@/componentes/ui/tabla-orden";
import {
  COLUMNAS_ORDENABLES,
  esOrdenable,
  normalizarApagadas,
  normalizarOrden,
  NOMBRE_COLUMNA,
  type ColumnaOrdenable,
} from "./columnas";
import { formatoDiagnostico } from "./diagnostico";
import { abreviaturaEspera } from "./espera";
import { ETIQUETA_ESTADO } from "./etiquetas";
import { medicoCorto, nombresCortosMedicos } from "./medicos";
import type { EstadoVisible } from "./tipos";

export type PestanaCenso = "oficial" | "mi_vista";
export const PESTANAS_CENSO: readonly PestanaCenso[] = ["oficial", "mi_vista"];

/** «Tarea» (solo la ve el jefe): botón para asignar un pendiente sin abrir la ficha. */
export const COLUMNA_TAREA = "tarea";
export type ClaveVista = ColumnaOrdenable | typeof COLUMNA_TAREA;

export function esClaveVista(c: unknown): c is ClaveVista {
  return c === COLUMNA_TAREA || (typeof c === "string" && esOrdenable(c));
}

// ── Filtros ─────────────────────────────────────────────────────────────────

export type FiltroColumna =
  | { tipo: "valores"; valores: string[] }
  | { tipo: "texto"; texto: string }
  | { tipo: "numero"; mayorQue: number | null; hasta: number | null }
  | { tipo: "fecha"; desde: string | null; hasta: string | null };

export type TipoFiltro = FiltroColumna["tipo"];

/** Qué filtro ofrece cada columna (estilo hoja de cálculo). */
export const TIPO_FILTRO: Record<ColumnaOrdenable, TipoFiltro> = {
  nss: "texto",
  agregado: "texto",
  nombre: "texto",
  edad: "valores",
  numero: "numero",
  ingreso: "fecha",
  dias: "numero",
  diagnostico: "texto",
  medico: "valores",
  estado: "valores",
  hb: "numero",
  labs: "texto",
  pendientes: "texto",
  valoraciones: "valores",
};

/** Columna «cama»: fija al inicio y no se ordena entre las demás, pero sí se filtra y ordena. */
export type ClaveFiltrable = ColumnaOrdenable | "cama";
export const TIPO_FILTRO_CAMA: TipoFiltro = "valores";

export function tipoFiltro(clave: ClaveFiltrable): TipoFiltro {
  return clave === "cama" ? TIPO_FILTRO_CAMA : TIPO_FILTRO[clave];
}

export function esFiltrable(c: unknown): c is ClaveFiltrable {
  return c === "cama" || (typeof c === "string" && esOrdenable(c));
}

/** Nombre de la columna en filtros, avisos y en el impreso. */
export function nombreFiltro(clave: ClaveFiltrable): string {
  if (clave === "cama") return "Cama";
  if (clave === "edad") return "Género";
  if (clave === "dias") return "Días";
  return NOMBRE_COLUMNA[clave];
}

/** Lo que hace falta del censo completo para leer un valor (médicos con su nombre corto). */
export interface ContextoVista {
  medicos: ReadonlyMap<string, string>;
  /**
   * Quien mira (su id de personal, de la sesión): «Mis pacientes» son los suyos como tratante.
   * En el servidor sale de la sesión, nunca del pedido.
   */
  yo?: string | null;
}

export function contextoVista(
  pacientes: readonly PacienteDelCenso[],
  yo: string | null = null,
): ContextoVista {
  return { medicos: nombresCortosMedicos(pacientes.map((p) => p.medico_tratante?.nombre)), yo };
}

/** ¿Es paciente de quien mira? (es su médico tratante). */
export function esMiPaciente(p: PacienteDelCenso, yo: string | null | undefined): boolean {
  return !!yo && p.medico_tratante?.id === yo;
}

export const SIN_CAMA = "Sin cama";
/** Filtro de la columna Cama: «Espera cama · URG», «Espera cama · REC» (0410). */
export const ESPERA_CAMA = "Espera cama";
export const SIN_ASIGNAR = "Sin asignar";
export const SIN_DATO = "Sin dato";

const SEXO: Record<string, string> = { M: "Hombre", F: "Mujer" };
const VALORACION: Record<string, string> = {
  apto: "Apto",
  no_apto: "No apto",
  apto_con_recomendaciones: "Apto c/rec.",
  pendiente: "Pendiente",
  no_requiere: "No requiere",
};

export function textoValoraciones(p: PacienteDelCenso): string {
  const v = (x: { resultado: string } | null | undefined) =>
    x ? (VALORACION[x.resultado] ?? x.resultado) : "—";
  return `${v(p.valoraciones.vpo)} · ${v(p.valoraciones.vpa)}`;
}

/** El médico como se ve en el censo («Dra. Cámara»), o «Sin asignar». */
export function medicoDeFila(p: PacienteDelCenso, ctx: ContextoVista): string {
  return medicoCorto(ctx.medicos, p.medico_tratante?.nombre) ?? SIN_ASIGNAR;
}

/** El valor que compara el filtro: texto (valores o «contiene»), número o día AAAA-MM-DD. */
export function valorFiltro(
  clave: ClaveFiltrable,
  p: PacienteDelCenso,
  ctx: ContextoVista,
): string | number | null {
  switch (clave) {
    case "cama":
      return (
        p.cama ??
        (p.espera_cama ? `${ESPERA_CAMA} · ${abreviaturaEspera(p.espera_cama)}` : SIN_CAMA)
      );
    case "nss":
      return `${p.paciente.nss ?? ""} ${p.paciente.nss_completo ?? ""}`;
    case "agregado":
      return p.paciente.agregado ?? "";
    case "nombre":
      return p.paciente.nombre;
    case "edad":
      return p.paciente.sexo ? (SEXO[p.paciente.sexo] ?? p.paciente.sexo) : SIN_DATO;
    case "numero":
      return p.numero;
    case "ingreso":
      return fechaMerida(new Date(p.ingreso_en));
    case "dias":
      return p.dias_estancia;
    case "diagnostico":
      return formatoDiagnostico(p.diagnostico);
    case "medico":
      return medicoDeFila(p, ctx);
    case "estado":
      return ETIQUETA_ESTADO[p.estadoEfectivo];
    case "hb":
      return p.labs.hb?.valor ?? null;
    case "labs":
      return p.alertasLab.map((a) => a.texto).join(" · ");
    case "pendientes":
      return p.pendientesTexto.join(" · ");
    case "valoraciones":
      return textoValoraciones(p);
  }
}

/**
 * Orden de los estados en el recorrido del paciente (los graves aparte, arriba). «Completar
 * protocolo» va entre «Recién ingresado» y «Listo para programar»: es el mismo tramo, más viejo.
 */
export const ORDEN_ESTADO: EstadoVisible[] = [
  "recien_ingresado",
  "en_protocolo",
  "listo_para_programar",
  "programado",
  "en_evolucion",
  "prealta",
  "listo_para_alta",
  "alta_demorada",
];

/** Valor con el que se ordena cada columna (el mismo en la tabla y en el impreso). */
export function valorOrden(clave: string, p: PacienteDelCenso, ctx: ContextoVista): ValorOrdenable {
  switch (clave) {
    case "cama":
      // Sin cama (espera cama o fuera sin cama): vacío, y ordenarFilas manda los vacíos SIEMPRE al
      // final, en ascendente y en descendente (0410: «al ordenar por cama van hasta abajo»). Antes
      // era "~", que el colador del español pone ANTES de los dígitos.
      return p.cama ?? null;
    case "numero":
      return p.numero;
    case "nombre":
      return p.paciente.nombre;
    case "nss":
      return p.paciente.nss ?? "";
    case "agregado":
      return p.paciente.agregado ?? "";
    case "edad":
      return p.paciente.edad;
    case "ingreso":
      return p.ingreso_en;
    case "dias":
      return p.dias_estancia;
    case "diagnostico":
      return formatoDiagnostico(p.diagnostico);
    case "medico":
      return medicoCorto(ctx.medicos, p.medico_tratante?.nombre) ?? "";
    case "estado":
      // Por el recorrido del paciente (grupos por estado), no alfabético.
      return `${p.grave ? "a" : "b"}${String.fromCharCode(97 + ORDEN_ESTADO.indexOf(p.estadoEfectivo))}-${p.cama ?? "zzz"}`;
    case "hb":
      return p.labs.hb?.valor ?? null;
    case "labs":
      return p.alertasLab.map((a) => a.texto).join(" · ");
    case "pendientes":
      return p.pendientes.length;
    case "valoraciones":
      return textoValoraciones(p);
    default:
      return null;
  }
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** ¿La fila pasa el filtro de la columna? */
export function cumpleFiltro(
  clave: ClaveFiltrable,
  f: FiltroColumna,
  p: PacienteDelCenso,
  ctx: ContextoVista,
): boolean {
  const v = valorFiltro(clave, p, ctx);
  switch (f.tipo) {
    case "valores":
      return f.valores.length === 0 || f.valores.includes(String(v ?? ""));
    case "texto": {
      const q = sinAcentos(f.texto);
      return !q || sinAcentos(String(v ?? "")).includes(q);
    }
    case "numero": {
      if (f.mayorQue === null && f.hasta === null) return true;
      if (typeof v !== "number") return false;
      return (f.mayorQue === null || v > f.mayorQue) && (f.hasta === null || v <= f.hasta);
    }
    case "fecha": {
      if (!f.desde && !f.hasta) return true;
      if (typeof v !== "string") return false;
      return (!f.desde || v >= f.desde) && (!f.hasta || v <= f.hasta);
    }
  }
}

export type FiltrosColumnas = Partial<Record<ClaveFiltrable, FiltroColumna>>;

/** ¿El filtro deja pasar todo (está vacío)? */
export function filtroVacio(f: FiltroColumna | undefined): boolean {
  if (!f) return true;
  switch (f.tipo) {
    case "valores":
      return f.valores.length === 0;
    case "texto":
      return !f.texto.trim();
    case "numero":
      return f.mayorQue === null && f.hasta === null;
    case "fecha":
      return !f.desde && !f.hasta;
  }
}

export function hayFiltros(filtros: FiltrosColumnas): boolean {
  return Object.values(filtros).some((f) => !filtroVacio(f));
}

export function filtrarPorColumnas<P extends PacienteDelCenso>(
  pacientes: readonly P[],
  filtros: FiltrosColumnas,
  ctx: ContextoVista,
): P[] {
  const activos = (Object.entries(filtros) as [ClaveFiltrable, FiltroColumna][]).filter(
    ([, f]) => !filtroVacio(f),
  );
  if (activos.length === 0) return [...pacientes];
  return pacientes.filter((p) => activos.every(([c, f]) => cumpleFiltro(c, f, p, ctx)));
}

/** Valores distintos de una columna (para la lista con casillas), en orden legible. */
export function valoresDeColumna(
  clave: ClaveFiltrable,
  pacientes: readonly PacienteDelCenso[],
  ctx: ContextoVista,
): { valor: string; n: number }[] {
  const m = new Map<string, number>();
  for (const p of pacientes) {
    const v = String(valorFiltro(clave, p, ctx) ?? "");
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  const lista = [...m].map(([valor, n]) => ({ valor, n }));
  if (clave === "estado") {
    const orden = ORDEN_ESTADO.map((e) => ETIQUETA_ESTADO[e]);
    return lista.sort((a, b) => orden.indexOf(a.valor) - orden.indexOf(b.valor));
  }
  const colador = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  const alFinal = new Set([SIN_CAMA, SIN_ASIGNAR, SIN_DATO]);
  const final = (v: string) => alFinal.has(v) || v.startsWith(`${ESPERA_CAMA} · `);
  return lista.sort(
    (a, b) => Number(final(a.valor)) - Number(final(b.valor)) || colador.compare(a.valor, b.valor),
  );
}

const fechaCorta = (iso: string) => iso.slice(5).split("-").reverse().join("/");

/** «Médico: Dra. Cámara, Dr. Uno» · «Días: más de 7» · «Diagnóstico contiene «cadera»». */
export function describirFiltro(clave: ClaveFiltrable, f: FiltroColumna): string | null {
  if (filtroVacio(f)) return null;
  const n = nombreFiltro(clave);
  switch (f.tipo) {
    case "valores":
      return `${n}: ${f.valores.join(", ")}`;
    case "texto":
      return `${n} contiene «${f.texto.trim()}»`;
    case "numero": {
      if (f.mayorQue !== null && f.hasta !== null)
        return `${n}: más de ${f.mayorQue} y hasta ${f.hasta}`;
      return f.mayorQue !== null ? `${n}: más de ${f.mayorQue}` : `${n}: hasta ${f.hasta}`;
    }
    case "fecha": {
      if (f.desde && f.hasta) return `${n}: del ${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)}`;
      return f.desde
        ? `${n}: desde el ${fechaCorta(f.desde)}`
        : `${n}: hasta el ${fechaCorta(f.hasta!)}`;
    }
  }
}

export function describirFiltros(filtros: FiltrosColumnas): string[] {
  return (Object.entries(filtros) as [ClaveFiltrable, FiltroColumna][])
    .map(([c, f]) => describirFiltro(c, f))
    .filter((x): x is string => !!x);
}

// ── Filtros rápidos de la barra (búsqueda, «Pend.», «+7 días», estado, médico) ──────────────

/** «Egresos» no filtra el censo: muestra otra lista (los egresos de hoy, solo lectura). */
export type Segmento = "todos" | "pendientes" | "estancia" | "sin_actualizar" | "egresos";
export type EstadoRapido = EstadoVisible | "graves" | "espera";

export interface FiltrosRapidos {
  busqueda: string;
  segmento: Segmento;
  estado: EstadoRapido | null;
  /** Nombre completo del médico tratante («Sin asignar» si no tiene). */
  medico: string | null;
  /**
   * «Mis pacientes» (entrevista del 2 dic, punto 18): solo los de quien mira como tratante. Quién
   * es «yo» no viaja aquí: lo pone la pantalla (o el servidor, de la sesión) en `ContextoVista`.
   */
  mios?: boolean;
}

export const SIN_FILTROS_RAPIDOS: FiltrosRapidos = {
  busqueda: "",
  segmento: "todos",
  estado: null,
  medico: null,
  mios: false,
};

export const NOMBRE_GRUPO_ESTADO: Record<EstadoVisible, string> = {
  recien_ingresado: "Recién ingresados",
  en_protocolo: "Completar protocolo",
  listo_para_programar: "Listos para programar",
  programado: "Programados",
  en_evolucion: "En evolución",
  prealta: "Prealta",
  listo_para_alta: "Listos para alta",
  alta_demorada: "Alta demorada",
};

export function hayFiltrosRapidos(r: FiltrosRapidos): boolean {
  return (
    !!r.busqueda.trim() ||
    !!r.mios ||
    (r.segmento !== "todos" && r.segmento !== "egresos") ||
    r.estado !== null ||
    r.medico !== null
  );
}

/**
 * Los filtros rápidos de la barra. «Mis pacientes» necesita a quien mira (`yo`); sin él no filtra
 * (nunca deja el censo vacío por no saber quién es).
 */
export function filtrarRapidos<P extends PacienteDelCenso>(
  pacientes: readonly P[],
  r: FiltrosRapidos,
  yo: string | null = null,
): P[] {
  const q = sinAcentos(r.busqueda);
  return pacientes.filter((p) => {
    if (r.mios && yo && !esMiPaciente(p, yo)) return false;
    if (r.segmento === "pendientes" && p.pendientes.length === 0) return false;
    if (r.segmento === "estancia" && !p.estanciaProlongada) return false;
    if (r.segmento === "sin_actualizar" && !p.faltaActualizacionHoy) return false;
    if (r.medico && (p.medico_tratante?.nombre ?? SIN_ASIGNAR) !== r.medico) return false;
    if (r.estado === "graves" && !p.grave) return false;
    if (r.estado === "espera" && !p.espera_cama) return false;
    if (r.estado && r.estado !== "graves" && r.estado !== "espera" && p.estadoEfectivo !== r.estado)
      return false;
    if (!q) return true;
    return sinAcentos(
      `${p.paciente.nombre} ${p.paciente.nss ?? ""} ${p.cama ?? ""} ${formatoDiagnostico(p.diagnostico)}`,
    ).includes(q);
  });
}

export function describirRapidos(r: FiltrosRapidos, ctx: ContextoVista): string[] {
  const salida: string[] = [];
  if (r.mios && ctx.yo) salida.push("mis pacientes");
  if (r.busqueda.trim()) salida.push(`búsqueda «${r.busqueda.trim()}»`);
  if (r.segmento === "pendientes") salida.push("con pendientes");
  if (r.segmento === "estancia") salida.push("estancia de más de 7 días");
  if (r.segmento === "sin_actualizar") salida.push("sin actualizar hoy");
  if (r.estado === "graves") salida.push("graves");
  else if (r.estado === "espera") salida.push("esperando cama");
  else if (r.estado) salida.push(`Estado: ${NOMBRE_GRUPO_ESTADO[r.estado]}`);
  if (r.medico) salida.push(`Médico: ${medicoCorto(ctx.medicos, r.medico) ?? r.medico}`);
  return salida;
}

// ── Vista guardada ───────────────────────────────────────────────────────────

export interface OrdenFilas {
  clave: ClaveFiltrable;
  direccion: "asc" | "desc";
}

export interface VistaCenso {
  /** Orden de las columnas (sin la cama, que va fija al inicio). Incluye «tarea». */
  orden: ClaveVista[];
  /** Columnas ocultas en esta vista. */
  ocultas: ClaveVista[];
  /** Columnas colapsadas (franja angosta con su inicial). */
  colapsadas: (ClaveVista | "cama")[];
  filtros: FiltrosColumnas;
  ordenFilas: OrdenFilas | null;
  /** Solo el jefe: la columna «Tarea» en la pestaña Oficial (solo él la ve). */
  tareaOficial: boolean;
}

/** Orden de fábrica de «Mi vista» con la tarea delante (como estaba en la tabla del jefe). */
function ordenConTarea(orden: readonly ColumnaOrdenable[]): ClaveVista[] {
  return [COLUMNA_TAREA, ...orden];
}

/** «Mi vista» como copia de la oficial: su orden y sus columnas; sin filtros; «Tarea» apagada. */
export function vistaDesdeOficial(ordenOficial: unknown, apagadasOficial: unknown): VistaCenso {
  return {
    orden: ordenConTarea(normalizarOrden(ordenOficial)),
    ocultas: [COLUMNA_TAREA, ...normalizarApagadas(apagadasOficial)],
    colapsadas: [],
    filtros: {},
    // Como abre la oficial en pantalla: por el recorrido del paciente (graves arriba).
    ordenFilas: { clave: "estado", direccion: "asc" },
    tareaOficial: false,
  };
}

const MAX_VALORES = 60;
const MAX_TEXTO = 80;

function texto(x: unknown, max = MAX_TEXTO): string | null {
  return typeof x === "string" ? x.slice(0, max) : null;
}
function numero(x: unknown): number | null {
  return typeof x === "number" && Number.isFinite(x) ? Math.round(x * 100) / 100 : null;
}
function fecha(x: unknown): string | null {
  return typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null;
}

/** Un filtro válido para su columna, o null (lo que no se entiende se descarta). */
export function normalizarFiltro(clave: ClaveFiltrable, entrada: unknown): FiltroColumna | null {
  if (!entrada || typeof entrada !== "object") return null;
  const e = entrada as Record<string, unknown>;
  const tipo = tipoFiltro(clave);
  if (e.tipo !== tipo) return null;
  let f: FiltroColumna;
  switch (tipo) {
    case "valores": {
      if (!Array.isArray(e.valores)) return null;
      const valores = [
        ...new Set(e.valores.map((v) => texto(v)).filter((v): v is string => v !== null)),
      ].slice(0, MAX_VALORES);
      f = { tipo, valores };
      break;
    }
    case "texto":
      f = { tipo, texto: texto(e.texto) ?? "" };
      break;
    case "numero":
      f = { tipo, mayorQue: numero(e.mayorQue), hasta: numero(e.hasta) };
      break;
    case "fecha":
      f = { tipo, desde: fecha(e.desde), hasta: fecha(e.hasta) };
      break;
  }
  return filtroVacio(f) ? null : f;
}

function listaDeClaves<T extends string>(x: unknown, valida: (c: unknown) => c is T): T[] {
  if (!Array.isArray(x)) return [];
  const salida: T[] = [];
  for (const c of x) if (valida(c) && !salida.includes(c)) salida.push(c);
  return salida;
}

/**
 * La vista guardada desde lo que llegue (base, cliente o cualquier cosa): solo claves conocidas,
 * filtros con su forma y tamaños acotados. Lo que falte sale de `base` (la copia de la oficial).
 * Nunca falla. Nombre y NSS no se ocultan.
 */
export function normalizarVista(entrada: unknown, base: VistaCenso): VistaCenso {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return base;
  const e = entrada as Record<string, unknown>;
  const orden = listaDeClaves(e.orden, esClaveVista);
  for (const c of base.orden) if (!orden.includes(c)) orden.push(c);
  const ocultas = Array.isArray(e.ocultas)
    ? listaDeClaves(e.ocultas, esClaveVista).filter((c) => c !== "nombre" && c !== "nss")
    : base.ocultas;
  const colapsadas = listaDeClaves(
    e.colapsadas,
    (c): c is ClaveVista | "cama" => c === "cama" || esClaveVista(c),
  );
  const filtros: FiltrosColumnas = {};
  if (e.filtros && typeof e.filtros === "object" && !Array.isArray(e.filtros)) {
    for (const [c, f] of Object.entries(e.filtros as Record<string, unknown>)) {
      if (!esFiltrable(c)) continue;
      const n = normalizarFiltro(c, f);
      if (n) filtros[c] = n;
    }
  }
  let ordenFilas: OrdenFilas | null = "ordenFilas" in e ? null : base.ordenFilas;
  const o = e.ordenFilas as Record<string, unknown> | null | undefined;
  if (
    o &&
    typeof o === "object" &&
    esFiltrable(o.clave) &&
    (o.direccion === "asc" || o.direccion === "desc")
  ) {
    ordenFilas = { clave: o.clave, direccion: o.direccion };
  }
  return {
    orden,
    ocultas,
    colapsadas,
    filtros,
    ordenFilas,
    tareaOficial: e.tareaOficial === true,
  };
}

/** Las columnas impresas de «Mi vista»: su orden, sin las ocultas y sin «Tarea». */
export function ordenVisibleParaImpreso(vista: VistaCenso): ColumnaOrdenable[] {
  return vista.orden.filter(
    (c): c is ColumnaOrdenable => c !== COLUMNA_TAREA && !vista.ocultas.includes(c),
  );
}

/** Columnas ordenables, todas, para lo que necesite enumerarlas. */
export const CLAVES_VISTA: readonly ClaveVista[] = [COLUMNA_TAREA, ...COLUMNAS_ORDENABLES];

/**
 * Lo que se ve en una pestaña: filtros rápidos, luego (en «Mi vista») los de columna, y el orden
 * de filas de «Mi vista» si lo hay. Lo usan la pantalla y el impreso.
 */
export function aplicarPresentacion<P extends PacienteDelCenso>(
  pacientes: readonly P[],
  p: {
    rapidos: FiltrosRapidos;
    filtros: FiltrosColumnas;
    ordenFilas: OrdenFilas | null;
  },
  ctx: ContextoVista,
): P[] {
  const filtrados = filtrarPorColumnas(
    filtrarRapidos(pacientes, p.rapidos, ctx.yo ?? null),
    p.filtros,
    ctx,
  );
  if (!p.ordenFilas) return filtrados;
  const { clave, direccion } = p.ordenFilas;
  return ordenarFilas(filtrados, (x) => valorOrden(clave, x, ctx), direccion);
}

// ── Impreso: lo que la pantalla le pide al servidor ─────────────────────────────

/** La pestaña abierta, sus filtros rápidos y (en «Mi vista») la vista: lo que se imprime. */
export interface PresentacionImpreso {
  pestana: PestanaCenso;
  rapidos: FiltrosRapidos;
  vista: VistaCenso | null;
  /**
   * En la oficial, las columnas colapsadas en esa pantalla (no se guardan): no salen en el papel,
   * como en «Mi vista» (entrevista del 2 dic, punto 19). En «Mi vista» van en `vista.colapsadas`.
   */
  colapsadas?: (ClaveVista | "cama")[];
}

const SEGMENTOS: readonly Segmento[] = [
  "todos",
  "pendientes",
  "estancia",
  "sin_actualizar",
  "egresos",
];

function normalizarRapidos(entrada: unknown): FiltrosRapidos {
  if (!entrada || typeof entrada !== "object") return SIN_FILTROS_RAPIDOS;
  const e = entrada as Record<string, unknown>;
  const estado =
    e.estado === "graves" ||
    e.estado === "espera" ||
    ORDEN_ESTADO.includes(e.estado as EstadoVisible)
      ? (e.estado as EstadoRapido)
      : null;
  return {
    busqueda: texto(e.busqueda) ?? "",
    segmento: SEGMENTOS.includes(e.segmento as Segmento) ? (e.segmento as Segmento) : "todos",
    estado,
    medico: texto(e.medico, 160),
    mios: e.mios === true,
  };
}

/**
 * Lo que llega del navegador para imprimir, normalizado: solo presentación conocida (pestaña,
 * filtros, columnas). Sirve solo para quitar filas y acomodar columnas de lo que el servidor ya
 * leyó con la sesión; nunca elige servicio, unidad ni pacientes por id.
 */
export function normalizarPresentacion(entrada: unknown, base: VistaCenso): PresentacionImpreso {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada))
    return { pestana: "oficial", rapidos: SIN_FILTROS_RAPIDOS, vista: null, colapsadas: [] };
  const e = entrada as Record<string, unknown>;
  const pestana: PestanaCenso = e.pestana === "mi_vista" ? "mi_vista" : "oficial";
  return {
    pestana,
    rapidos: normalizarRapidos(e.rapidos),
    vista: pestana === "mi_vista" ? normalizarVista(e.vista, base) : null,
    colapsadas:
      pestana === "oficial"
        ? listaDeClaves(
            e.colapsadas,
            (c): c is ClaveVista | "cama" => c === "cama" || esClaveVista(c),
          )
        : [],
  };
}
