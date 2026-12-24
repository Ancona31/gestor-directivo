/**
 * Prioritarios del jefe (etapa 1 de la pendientera; 0380). Reglas puras: leer lo que manda la base
 * (`app.prioritarios()` / `app.prioritarios_del_jefe()`), elegir cuál se muestra a quien mira,
 * decidir su botón y escribir los textos (aviso, «desde hace», estado para el jefe).
 *
 * Dos niveles que nunca se confunden en pantalla [Ángel, 2-dic]: «Del jefe» es una etiqueta gris,
 * no urgente (`pendientes.del_jefe`); «Prioritario del jefe» es a la brevedad, en rojo, con avisos.
 * La palabra «prioritario» nunca se usa para lo que solo es «del jefe».
 *
 * Sin reloj propio: la hora llega en la entrada (`ahora`), como en `tarjetaAhora`.
 */
import { nombreCorto } from "./censo/solicitud";
import type { TipoPendiente } from "./censo/tipos";
import { solicitudDesdeBase, type SolicitudPendiente } from "./censo/ciclo";
import { textoSinQuien } from "./censo/etiquetas";
import { hiloDesdeBase, type NodoHilo } from "./censo/hilo";

export interface PersonaBreve {
  id: string;
  nombre: string;
  grado?: string | null;
}

export type MotivoNoSePudo =
  "paciente_no_disponible" | "falta_material" | "depende_de_otro" | "ya_no_aplica" | "otro";

/** Motivos de un toque, en el orden en que se ofrecen (cero texto obligatorio). */
export const MOTIVOS_NO_SE_PUDO: readonly { clave: MotivoNoSePudo; texto: string }[] = [
  { clave: "paciente_no_disponible", texto: "El paciente no está disponible" },
  { clave: "depende_de_otro", texto: "Depende de otro servicio" },
  { clave: "falta_material", texto: "Falta material o insumo" },
  { clave: "ya_no_aplica", texto: "Ya no aplica" },
  { clave: "otro", texto: "Otro motivo" },
];

export const TEXTO_MOTIVO: Record<MotivoNoSePudo, string> = Object.fromEntries(
  MOTIVOS_NO_SE_PUDO.map((m) => [m.clave, m.texto]),
) as Record<MotivoNoSePudo, string>;

export interface Prioritario {
  id: string;
  pendienteId: string;
  estanciaId: string;
  cama: string | null;
  paciente: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  datos: unknown;
  delJefe: boolean;
  nota: string | null;
  marcadaEn: string;
  marcadaPor: PersonaBreve | null;
  /** 0 la primera hora; 1 desde los 60 min… (la base la deriva al leer). */
  ronda: number;
  /** A quién se dirigió (asignación vigente), o null: «a quien lo tome». */
  para: (PersonaBreve & { desde: string; porJefe: boolean }) | null;
  paraMi: boolean;
  loTiene: (PersonaBreve & { desde: string }) | null;
  loTengo: boolean;
  noSePudo: {
    motivo: MotivoNoSePudo;
    nota: string | null;
    en: string;
    por: PersonaBreve | null;
  } | null;
  /** Quien mira es de quienes pueden actuar (lo tiene, asignado o guardia activa). */
  puedoActuar: boolean;
  /** Quien mira es residente del servicio (toma y dice «no se pudo»); igual en toda la lectura. */
  soyResidente?: boolean;
  /** Solo en la lectura del jefe. */
  vistos?: { n: number; total: number; sinVer: string[]; primeraToma: string | null };
  /** Primer tiempo cumplido de su pendiente (0401), si es una solicitud (1303: viene en la lectura). */
  solicitud?: SolicitudPendiente | null;
  /** Su lugar en una valoración viva (0462; 1303). */
  hilo?: NodoHilo | null;
}

/** Qué es, con el texto de la tarjeta según su tiempo y su fase (sin quién lo pidió). */
export function textoDe(
  p: Pick<Prioritario, "tipo" | "descripcion" | "datos" | "solicitud" | "hilo">,
): string {
  return textoSinQuien(p);
}

export interface AvisoPrioritario {
  prioridadId: string;
  clase: "nuevo" | "asignado" | "realerta";
  ronda: number;
  claves: { prioridad_id: string; ronda: number; desde: string }[];
}

export interface CerradoDelDia {
  id: string;
  pendienteId: string;
  estanciaId: string;
  cama: string | null;
  paciente: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  datos: unknown;
  marcadaEn: string;
  cerradoEn: string;
  estado: "resuelto" | "cancelado";
  egreso: boolean;
  /** Cómo salió del censo (0593): la defunción y el retiro por error lo cierran solos. */
  egresoTipo: string | null;
  cerradoPor: PersonaBreve | null;
  primeraToma: string | null;
}

export interface LecturaPrioritarios {
  generadoEn: string;
  realertaMin: number;
  sinTomarMin: number;
  yo: string | null;
  soyResidente: boolean;
  activos: Prioritario[];
  avisos: AvisoPrioritario[];
  /** Solo en la lectura del jefe. */
  delDia?: CerradoDelDia[];
  mes?: { n: number; medianaMin: number | null };
  /**
   * El jefe pidió que la guardia entregue (0582): lo ven todos los residentes por el mismo camino
   * de los prioritarios; se quita solo al entregarse. null o ausente: no hay pedido vigente.
   */
  entregaPedida?: EntregaPedida | null;
}

/** «Entregar la guardia · la pidió el jefe» (o su texto), anclado al relevo, no a un paciente. */
export interface EntregaPedida {
  id: string;
  nota: string;
  pedidaEn: string;
  pedidaPor: string | null;
  /** Letra de la guardia que debe la entrega. */
  guardia: string | null;
}

export const SIN_PRIORITARIOS: LecturaPrioritarios = {
  generadoEn: "",
  realertaMin: 60,
  sinTomarMin: 15,
  yo: null,
  soyResidente: false,
  activos: [],
  avisos: [],
};

// ── Lectura (nunca falla: lo que no tenga la forma esperada se descarta) ─────────
type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null;
const txt = (x: unknown): string | null => (typeof x === "string" ? x : null);
const num = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);

function persona(x: unknown): PersonaBreve | null {
  const o = obj(x);
  const id = txt(o?.id);
  const nombre = txt(o?.nombre);
  return id && nombre ? { id, nombre, grado: txt(o?.grado) } : null;
}

function prioritario(x: unknown): Prioritario | null {
  const o = obj(x);
  if (!o) return null;
  const id = txt(o.id);
  const pendienteId = txt(o.pendiente_id);
  const estanciaId = txt(o.estancia_id);
  const marcadaEn = txt(o.marcada_en);
  const tipo = txt(o.tipo) as TipoPendiente | null;
  if (!id || !pendienteId || !estanciaId || !marcadaEn || !tipo) return null;
  const para = obj(o.para);
  const paraP = persona(para);
  const tiene = obj(o.lo_tiene);
  const tieneP = persona(tiene);
  const nsp = obj(o.no_se_pudo);
  const vistos = obj(o.vistos);
  return {
    id,
    pendienteId,
    estanciaId,
    cama: txt(o.cama),
    paciente: txt(o.paciente) ?? "",
    tipo,
    descripcion: txt(o.descripcion),
    datos: o.datos ?? null,
    delJefe: o.del_jefe === true,
    nota: txt(o.nota),
    marcadaEn,
    marcadaPor: persona(o.marcada_por),
    ronda: num(o.ronda),
    para: paraP
      ? { ...paraP, desde: txt(para?.desde) ?? marcadaEn, porJefe: para?.por_jefe === true }
      : null,
    paraMi: o.para_mi === true,
    loTiene: tieneP ? { ...tieneP, desde: txt(tiene?.desde) ?? marcadaEn } : null,
    loTengo: o.lo_tengo === true,
    noSePudo: nsp
      ? {
          motivo: (txt(nsp.motivo) ?? "otro") as MotivoNoSePudo,
          nota: txt(nsp.nota),
          en: txt(nsp.en) ?? marcadaEn,
          por: persona(nsp.por),
        }
      : null,
    puedoActuar: o.puedo_actuar === true,
    solicitud: solicitudDesdeBase(o.solicitud),
    hilo: hiloDesdeBase(o.hilos),
    vistos: vistos
      ? {
          n: num(vistos.n),
          total: num(vistos.total),
          sinVer: Array.isArray(vistos.sin_ver)
            ? vistos.sin_ver.filter((s): s is string => typeof s === "string")
            : [],
          primeraToma: txt(vistos.primera_toma),
        }
      : undefined,
  };
}

function aviso(x: unknown): AvisoPrioritario | null {
  const o = obj(x);
  const prioridadId = txt(o?.prioridad_id);
  const clase = txt(o?.clase);
  if (!o || !prioridadId || (clase !== "nuevo" && clase !== "asignado" && clase !== "realerta"))
    return null;
  const claves = (Array.isArray(o.claves) ? o.claves : [])
    .map((c) => obj(c))
    .filter((c): c is Obj => Boolean(c && txt(c.prioridad_id) && txt(c.desde)))
    .map((c) => ({
      prioridad_id: txt(c.prioridad_id)!,
      ronda: num(c.ronda),
      desde: txt(c.desde)!,
    }));
  return { prioridadId, clase, ronda: num(o.ronda), claves };
}

function cerrado(x: unknown): CerradoDelDia | null {
  const o = obj(x);
  if (!o) return null;
  const id = txt(o.id);
  const pendienteId = txt(o.pendiente_id);
  const estanciaId = txt(o.estancia_id);
  const marcadaEn = txt(o.marcada_en);
  const cerradoEn = txt(o.cerrado_en);
  const tipo = txt(o.tipo) as TipoPendiente | null;
  if (!id || !pendienteId || !estanciaId || !marcadaEn || !cerradoEn || !tipo) return null;
  return {
    id,
    pendienteId,
    estanciaId,
    cama: txt(o.cama),
    paciente: txt(o.paciente) ?? "",
    tipo,
    descripcion: txt(o.descripcion),
    datos: o.datos ?? null,
    marcadaEn,
    cerradoEn,
    estado: o.estado === "resuelto" ? "resuelto" : "cancelado",
    egreso: o.egreso === true,
    egresoTipo: txt(o.egreso_tipo),
    cerradoPor: persona(o.cerrado_por),
    primeraToma: txt(o.primera_toma),
  };
}

export function leerPrioritarios(entrada: unknown): LecturaPrioritarios {
  const o = obj(entrada);
  if (!o) return SIN_PRIORITARIOS;
  const ajustes = obj(o.ajustes);
  const mes = obj(o.mes);
  return {
    generadoEn: txt(o.generado_en) ?? "",
    realertaMin: num(ajustes?.realerta_min, 60),
    sinTomarMin: num(ajustes?.sin_tomar_min, 15),
    yo: txt(o.yo),
    soyResidente: o.soy_residente === true,
    activos: (Array.isArray(o.activos) ? o.activos : [])
      .map(prioritario)
      .filter((p): p is Prioritario => p !== null)
      .map((p) => ({ ...p, soyResidente: o.soy_residente === true })),
    avisos: (Array.isArray(o.avisos) ? o.avisos : [])
      .map(aviso)
      .filter((a): a is AvisoPrioritario => a !== null),
    delDia: Array.isArray(o.del_dia)
      ? o.del_dia.map(cerrado).filter((c): c is CerradoDelDia => c !== null)
      : undefined,
    mes: mes
      ? { n: num(mes.n), medianaMin: typeof mes.mediana_min === "number" ? mes.mediana_min : null }
      : undefined,
    entregaPedida: entregaPedida(o.entrega_pedida),
  };
}

function entregaPedida(x: unknown): EntregaPedida | null {
  const o = obj(x);
  const id = txt(o?.id);
  const nota = txt(o?.nota);
  const pedidaEn = txt(o?.pedida_en);
  if (!o || !id || !nota || !pedidaEn) return null;
  return {
    id,
    nota,
    pedidaEn,
    pedidaPor: txt(obj(o.pedida_por)?.nombre),
    guardia: txt(obj(o.entrega)?.nombre),
  };
}

// ── Qué ve quien mira ────────────────────────────────────────────────────────────
/**
 * La cola completa en el orden de quien mira: primero lo suyo (lo tiene o se lo asignaron), luego
 * el resto por hora de marcado (el más antiguo primero). El orden no lo cambia nada más.
 */
export function colaDe(l: Pick<LecturaPrioritarios, "activos">): Prioritario[] {
  const mio = (p: Prioritario) => p.loTengo || (p.paraMi && !p.loTiene);
  return [...l.activos].sort(
    (a, b) =>
      Number(mio(b)) - Number(mio(a)) ||
      Date.parse(a.marcadaEn) - Date.parse(b.marcadaEn) ||
      a.id.localeCompare(b.id),
  );
}

/** «Voy yo» si nadie lo tiene y no hay «no se pudo»; «Hecho» si lo tengo yo; null si no me toca. */
export type BotonPrioritario = "voy_yo" | "hecho" | null;

export function botonDe(p: Prioritario, soyResidente: boolean): BotonPrioritario {
  if (!soyResidente || p.noSePudo) return null;
  if (p.loTengo) return "hecho";
  if (!p.loTiene) return "voy_yo";
  return null;
}

/**
 * Cuál se muestra (UNO a la vista; entrevista del 2-dic, punto 14) y si es el escalón 1 de la
 * tarjeta «Ahora» para quien mira:
 *  - el que tengo yo; si no, el que me asignaron y nadie tiene;
 *  - si no, el primero de la cola que nadie tiene ni está dirigido a otra persona;
 *  - si no, el más antiguo, solo para verlo (lo lleva otra persona o espera al jefe).
 * `escalon` = hay botón para quien mira (residente con algo que hacer).
 */
export function elQueSeMuestra(
  l: Pick<LecturaPrioritarios, "activos" | "soyResidente">,
): { p: Prioritario; boton: BotonPrioritario; escalon: boolean } | null {
  const cola = colaDe(l);
  if (cola.length === 0) return null;
  const mio =
    cola.find((p) => p.loTengo) ?? cola.find((p) => p.paraMi && !p.loTiene && !p.noSePudo);
  const libre = cola.find((p) => !p.loTiene && !p.para && !p.noSePudo);
  const p = mio ?? (l.soyResidente ? libre : undefined) ?? cola[0];
  const boton = botonDe(p, l.soyResidente);
  // El de otra persona (dirigido a otro) no ocupa mi tarjeta aunque pueda tomarlo.
  const escalon = boton !== null && (p.loTengo || p.paraMi || !p.para);
  return { p, boton: escalon ? boton : null, escalon };
}

// ── Textos ─────────────────────────────────────────────────────────────────────
/** «hace 4 min», «hace 1 h 12 min», «hace 3 h». */
export function haceCuanto(desde: string, ahora: string | Date): string {
  const min = Math.max(0, Math.floor((+new Date(ahora) - Date.parse(desde)) / 60_000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `hace ${h} h ${m} min` : `hace ${h} h`;
}

/** «1 h 12 min», «45 min». */
export function duracion(desde: string, hasta: string | Date): string {
  const min = Math.max(0, Math.round((+new Date(hasta) - Date.parse(desde)) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «R2 Ku» o «Ku»: apellido con grado, como en las asignaciones (0352). */
export function corto(p: PersonaBreve | null | undefined): string {
  if (!p) return "";
  const apellido = nombreCorto(p.nombre);
  return p.grado ? `${p.grado} ${apellido}` : apellido;
}

/** Dónde está: «308 · Ku Canché, Pedro» o solo el nombre si no tiene cama. */
export function dondeEsta(p: Pick<Prioritario, "cama" | "paciente">): string {
  return p.cama ? `${p.cama} · ${p.paciente}` : p.paciente;
}

/** Estado corto para la franja y la cola: quién lo tiene, para quién o qué pasó. */
export function estadoCorto(p: Prioritario, ahora: string | Date): string {
  if (p.noSePudo)
    return `No se pudo: ${TEXTO_MOTIVO[p.noSePudo.motivo].toLowerCase()}${p.noSePudo.nota ? ` («${p.noSePudo.nota}»)` : ""} · espera al jefe`;
  if (p.loTengo) return `Lo tienes tú · ${haceCuanto(p.loTiene?.desde ?? p.marcadaEn, ahora)}`;
  if (p.loTiene) return `Lo tiene ${corto(p.loTiene)} · ${haceCuanto(p.loTiene.desde, ahora)}`;
  if (p.paraMi) return "Te lo asignó el jefe";
  if (p.para) return `Para ${corto(p.para)}`;
  return "A quien lo tome";
}

/** Título de la hoja de aviso (una hoja; si son varios, su lista). */
export function tituloAvisos(avisos: readonly AvisoPrioritario[]): string {
  if (avisos.length > 1) {
    const realertas = avisos.filter((a) => a.clase === "realerta").length;
    return realertas === avisos.length
      ? `${avisos.length} prioritarios siguen sin resolver`
      : `${avisos.length} pendientes prioritarios del jefe`;
  }
  const a = avisos[0];
  if (!a) return "";
  return a.clase === "realerta"
    ? "Este pendiente prioritario sigue sin resolver"
    : a.clase === "asignado"
      ? "El jefe asignó un pendiente prioritario"
      : "El jefe marcó un pendiente como prioritario";
}

/** Renglón de la hoja para un aviso: qué, de quién, para quién y cuánto lleva. */
export function lineaAviso(
  a: AvisoPrioritario,
  p: Prioritario,
  texto: string,
  ahora: string | Date,
): { titulo: string; detalle: string } {
  const quien = p.paraMi ? "a ti" : p.para ? corto(p.para) : null;
  const encabezado =
    a.clase === "realerta"
      ? `Lleva ${duracion(p.marcadaEn, ahora)} sin resolverse`
      : a.clase === "asignado"
        ? `El jefe lo asignó ${quien === "a ti" ? "a ti" : `a ${quien}`}`
        : "A quien lo tome";
  return {
    titulo: `${texto} · ${dondeEsta(p)}`,
    detalle: [
      encabezado,
      a.clase === "realerta" ? estadoCorto(p, ahora) : null,
      p.nota ? `«${p.nota}»` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

// ── Para el jefe ─────────────────────────────────────────────────────────────────
export type TonoJefe = "rojo" | "naranja" | "gris" | "verde";

/**
 * Estado de un prioritario en «Mis prioritarios»: sin ver · visto por N · sin tomar (destacado a
 * los 15 min) · lo tomó X hace N min · no se pudo y por qué.
 */
export function estadoParaJefe(
  p: Prioritario,
  ahora: string | Date,
  sinTomarMin = 15,
): { texto: string; tono: TonoJefe; sinTomar: boolean } {
  if (p.noSePudo)
    return {
      texto: `No se pudo · ${corto(p.noSePudo.por)}: ${TEXTO_MOTIVO[p.noSePudo.motivo].toLowerCase()}${p.noSePudo.nota ? ` («${p.noSePudo.nota}»)` : ""}`,
      tono: "rojo",
      sinTomar: false,
    };
  if (p.loTiene)
    return {
      texto: `Lo tomó ${corto(p.loTiene)} ${haceCuanto(p.loTiene.desde, ahora)}`,
      tono: "gris",
      sinTomar: false,
    };
  const min = (+new Date(ahora) - Date.parse(p.marcadaEn)) / 60_000;
  const v = p.vistos;
  const visto = !v ? "" : v.n === 0 ? "sin ver" : `visto por ${v.n} de ${v.total}`;
  const sinTomar = min >= sinTomarMin;
  return {
    texto: [sinTomar ? `Sin tomar · ${haceCuanto(p.marcadaEn, ahora)}` : "Sin tomar aún", visto]
      .filter(Boolean)
      .join(" · "),
    tono: sinTomar ? "naranja" : "gris",
    sinTomar,
  };
}

/**
 * Resumen de «Mis prioritarios» para la cabeza de su tarjeta o celda: «1 prioritario abierto» ·
 * «1 no se pudo · 1 sin tomar · 2 hechos hoy». Regla pura: la usan el tablero (componente de
 * servidor) y la zona del jefe (cliente).
 */
export function resumenMisPrioritarios(l: LecturaPrioritarios, ahora: string) {
  const activos = l.activos;
  const estados = activos.map((p) => estadoParaJefe(p, ahora, l.sinTomarMin));
  const sinTomar = estados.filter((e) => e.sinTomar).length;
  const noSePudo = activos.filter((p) => p.noSePudo).length;
  const hechos = (l.delDia ?? []).filter((c) => c.estado === "resuelto").length;
  return {
    hay: activos.length > 0 || (l.delDia ?? []).length > 0,
    titulo:
      activos.length === 0
        ? "Mis prioritarios · al corriente"
        : activos.length === 1
          ? "1 prioritario abierto"
          : `${activos.length} prioritarios abiertos`,
    detalle:
      [
        noSePudo ? `${noSePudo} no se pudo` : null,
        sinTomar ? `${sinTomar} sin tomar` : null,
        hechos ? `${hechos} ${hechos === 1 ? "hecho" : "hechos"} hoy` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "en curso",
    atencion: noSePudo > 0 || sinTomar > 0,
  };
}

/**
 * «Hecho por R2 Ku en 42 min» / «Egresó sin resolverse». Con un prioritario abierto solo se sale
 * por defunción, alta voluntaria, traslado a otra unidad (0602) o retiro por error (0593), y ahí
 * se cierra solo: se dice cuál.
 */
export function textoCerrado(c: CerradoDelDia): string {
  if (c.estado === "cancelado") {
    if (!c.egreso) return "Se canceló sin resolverse";
    if (c.egresoTipo === "defuncion") return "Ya no aplica: falleció";
    if (c.egresoTipo === "registro_invalido") return "Ya no aplica: registro retirado";
    if (c.egresoTipo === "alta_voluntaria") return "No se completó: alta voluntaria";
    if (c.egresoTipo === "traslado") return "No se completó: traslado a otra unidad";
    return "Egresó sin resolverse";
  }
  const por = c.cerradoPor ? ` por ${corto(c.cerradoPor)}` : "";
  return `Hecho${por} en ${duracion(c.marcadaEn, c.cerradoEn)}`;
}

/** Por pendiente, para las marcas de ficha, censo, listas, impreso y entrega. */
export function prioritariosPorPendiente(l: Pick<LecturaPrioritarios, "activos">) {
  return new Map(l.activos.map((p) => [p.pendienteId, p]));
}
