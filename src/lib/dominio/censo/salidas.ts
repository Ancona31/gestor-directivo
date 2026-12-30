/**
 * Salidas del censo: lo que no depende de la pantalla (tipos, planes, candados, horas y la tarjeta
 * de la entrega). Vino textual de src/componentes/censo/salidas/flujo-salidas.ts, que lo reexporta;
 * allá quedan los pasos de los embudos (dependen de tipos de `@/componentes/ui`). Puro, sin React,
 * sin Next y sin red: lo puede llamar cualquier proceso (docs/auditoria-arquitectura.md §6, punto 3).
 */
import type {
  SalidaOperado,
  TipoPendiente,
  EstadoVisible,
  TipoEgreso,
  MedioEgreso,
  DecisionPendiente,
} from "./tipos";
import type { EstadoVisto, GraveVisto } from "./lo-visto";
import type { MotivoPorCorregir } from "./motivo-del-estado";
import { motivoDelBase, PETICION_DEL_BASE } from "./peticion-del-base";
import { instanteDePared } from "../corte-guardia";
import { fechaEnZona, paredEnZona } from "../fechas";
import { ahoraDelServidor } from "../reloj";
import { diasHasta, sumarDias } from "./alta";
import { ETIQUETA_EGRESO, ETIQUETA_MEDIO_EGRESO, textoPendiente, ETIQUETA_VIA } from "./etiquetas";
import type {
  CirugiaAparte,
  CirugiaDeLaEntrega,
  EntregaDeGuardiaCrudo,
  FilaCenso,
  MotivoDetencion,
  SeccionEntrega,
} from "./fila";
import { type SalidaDeUnidad, horaCorta, queYDonde, fueraSinCama } from "./fuera";
import { formatoDiagnostico, formatoProcedimiento } from "./diagnostico";
import { avisosDelIngreso, faltanDelIngreso } from "./por-completar";
import { dondeEspera, tiempoEsperaDe } from "./espera";
import { motivoManejoConjunto } from "./conjunto";
import { camaAjena } from "./reglas";
import { duracionCorta } from "./antiguedad";
import { textoLaboratorio } from "./laboratorios";
import { CAUSA_SIN_AMBULANCIA } from "./demora";
import type { CirugiaDelPlan } from "./egreso-con-cirugia";

/** Así empieza lo que contesta la base si otro egreso llegó antes (1376): quién, cuándo y qué quedó. */
export const YA_ESTABA_EGRESADO = "Ya estaba egresado";

export const OTRA = "__otra";
export const DESPUES = "__despues";
export const RESUMEN = "resumen";

export type Respuestas = Readonly<Record<string, string | undefined>>;

/** Respuesta efectiva: la escrita si se eligió "Otra…". */
export function valor(a: Respuestas, k: string): string | undefined {
  const v = a[k];
  if (v === OTRA) return a[`${k}_txt`]?.trim() || undefined;
  return v;
}

export const SERVICIOS_INTERCONSULTA = [
  "Medicina Interna",
  "Terapia intensiva",
  "Cardiología",
  "Cirugía general",
] as const;
export const MOTIVOS_OTRO_SERVICIO = [
  "Manejo conjunto",
  "Infarto",
  "Tromboembolia pulmonar",
  "Desaturación",
  "Insuficiencia cardiaca descompensada",
  "Sepsis",
] as const;

export interface ContextoOtroServicio {
  /** Servicios del catálogo de interconsultas (vacío: los de fábrica). */
  servicios?: readonly string[];
  /** Su cama de ahora (para "Conserva su cama"). */
  camaActual?: string | null;
  /** Ya está en cama de otro servicio. */
  camaAjena?: boolean;
}

/** ¿Este "pasa a otro servicio" libera la cama de Ortopedia? */
export function liberaCama(a: Respuestas, c: ContextoOtroServicio, pre = ""): string | null {
  return a[`${pre}ou`] === OTRA && c.camaActual && !c.camaAjena ? c.camaActual : null;
}

/** La unidad elegida o escrita (undefined si quedó para después). */
export function destinoElegido(a: Respuestas, pre = ""): string | undefined {
  const v = a[`${pre}ud`];
  if (v === undefined || v === DESPUES) return undefined;
  return valor(a, `${pre}ud`)?.trim() || undefined;
}

/** Fechas de un toque para el traslado a otra unidad: hoy y los tres días siguientes (los del hospital). */
export function fechasProximas(
  ahora: Date,
  zona?: string | null,
): { valor: string; titulo: string }[] {
  const hoy = fechaEnZona(ahora, zona);
  return [0, 1, 2, 3].map((n) => {
    const valor = sumarDias(hoy, n);
    const bonita = new Date(`${valor}T12:00:00Z`).toLocaleDateString("es-MX", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return { valor, titulo: `${n === 0 ? "Hoy · " : n === 1 ? "Mañana · " : ""}${bonita}` };
  });
}

const NOMBRE_DIA: Readonly<Record<number, string>> = {
  [-1]: "Mañana",
  0: "Hoy",
  1: "Ayer",
  2: "Antier",
};

/** Un día (AAAA-MM-DD) en palabras: «Mañana», «Hoy», «Ayer», «Antier» o «vie 25 de dic». */
export function diaEnPalabras(dia: string, ahora: Date, zona?: string | null): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return dia;
  const hace = diasHasta(dia, fechaEnZona(ahora, zona));
  return (
    NOMBRE_DIA[hace] ??
    new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-MX", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
  );
}

export const HORAS_TERCER_NIVEL = ["07:00", "08:00", "09:00", "10:00", "12:00"] as const;

/** "2026-11-30" + "08:00" → instante ISO de esa hora en la unidad (sin zona, la de fábrica). */
export function instanteMerida(fecha: string, hora: string, zona?: string | null): string {
  return instanteDePared(fecha, hora, zona).toISOString();
}

// ── Salida del operado ─────────────────────────────────────────────────────────
export const COMPLICACIONES = [
  "Infección de sitio quirúrgico",
  "Sangrado",
  "Trombosis",
  "Lesión neurovascular",
  "Falla de material",
] as const;

/** Motivos de un toque de "en evolución" en la salida (subconjunto de MOTIVOS_EN_EVOLUCION). */
export const MOTIVOS_SALIDA_EVOLUCION = [
  "Complicación posquirúrgica",
  "Se agravó",
  "A cargo de otro servicio",
  "Espera de traslado a otra unidad",
] as const;

export interface ContextoSalida {
  /** app.fn_salida_operado sugiere Hb (cirugía mayor o sangrado > 100 ml, sin Hb posterior). */
  sugerirHb: boolean;
  sangradoMl: number | null;
  cirugiaMayor: boolean;
  /** "mañana 14:20" (24 h después de la salida de quirófano); la base fija el reloj. */
  prealtaEstimada: string | null;
  ahora: Date;
  /** Zona de la unidad. */
  zona?: string | null;
  /** Lista de unidades de destino del jefe (traslado a otra unidad). */
  unidadesDestino?: readonly string[];
  /** Servicios y cama para "A cargo de otro servicio". */
  otroServicio?: ContextoOtroServicio;
}

/** El motivo de «en evolución» al registrar un traslado a otra unidad. */
export const ESPERA_TRASLADO = "Espera de traslado a otra unidad";

/** Operaciones de la salida, en orden. La primera es siempre la salida (con su motivo). */
export type OperacionSalida =
  | { tipo: "salida"; salida: SalidaOperado; motivo?: string }
  | { tipo: "pendiente"; pendiente: TipoPendiente }
  | { tipo: "pendiente_libre"; texto: string }
  | { tipo: "grave"; motivo: string }
  | { tipo: "otro_servicio"; servicio: string; motivo: string; conserva: boolean; cama?: string }
  | { tipo: "tercer_nivel"; fecha: string; folio?: string; destino?: string };

export function planOtroServicio(
  a: Respuestas,
  pre = "",
): Extract<OperacionSalida, { tipo: "otro_servicio" }> {
  const ou = a[`${pre}ou`];
  const txt = a[`${pre}ou_txt`];
  return {
    tipo: "otro_servicio",
    servicio: valor(a, `${pre}os`) ?? "",
    motivo: valor(a, `${pre}om`) ?? "",
    conserva: ou !== OTRA,
    cama: ou === OTRA && txt && txt !== DESPUES ? txt.trim().toUpperCase() : undefined,
  };
}

export function planTercerNivel(a: Respuestas, pre = "", zona?: string | null): OperacionSalida[] {
  const fecha = valor(a, `${pre}tf`) ?? "";
  const hora = valor(a, `${pre}th`) ?? "08:00";
  const folio = a[`${pre}tfo`];
  const ops: OperacionSalida[] = [
    {
      tipo: "tercer_nivel",
      fecha: instanteMerida(fecha, hora, zona),
      folio: folio && folio !== DESPUES ? folio.trim().toUpperCase() : undefined,
      destino: destinoElegido(a, pre),
    },
  ];
  if (!folio || folio === DESPUES)
    ops.push({ tipo: "pendiente_libre", texto: "Capturar folio del traslado" });
  return ops;
}

export function planSalida(a: Respuestas, c: ContextoSalida): OperacionSalida[] {
  const salida = a.salida as SalidaOperado;
  const ops: OperacionSalida[] = [];
  if (salida === "en_evolucion") {
    const m = a.motivo ?? "";
    const comp = a.comp && a.comp !== DESPUES ? valor(a, "comp") : undefined;
    const motivo = m === PETICION_DEL_BASE ? (motivoDelBase(a.razon) ?? m) : m;
    ops.push({ tipo: "salida", salida, motivo: comp ? `${m}: ${comp}` : motivo });
    if (m === "Complicación posquirúrgica" && (!a.comp || a.comp === DESPUES))
      ops.push({ tipo: "pendiente_libre", texto: "Registrar la complicación" });
    if (m === "Se agravó" && a.gq === "si")
      ops.push({ tipo: "grave", motivo: valor(a, "s_gm") ?? "" });
    if (m === "A cargo de otro servicio") ops.push(planOtroServicio(a, "s_"));
    if (m === "Espera de traslado a otra unidad") ops.push(...planTercerNivel(a, "s_", c.zona));
  } else {
    ops.push({ tipo: "salida", salida });
  }
  if (c.sugerirHb && a.hb === "si") ops.push({ tipo: "pendiente", pendiente: "hb_posquirurgica" });
  return ops;
}

export function textoGuardarSalida(a: Respuestas): string {
  return a.salida === "alta"
    ? "Guardar · Alta"
    : a.salida === "prealta"
      ? "Guardar · Prealta"
      : "Guardar · En evolución";
}

// ── Egreso ─────────────────────────────────────────────────────────────────────
export interface PendienteParaEgreso {
  id: string;
  texto: string;
  /** Del protocolo prequirúrgico: si se va sin operarse, se cierra solo (no se pregunta). */
  protocolo?: boolean;
  /**
   * Prioritario del jefe (0380): bloquea el alta y el cambio de servicio. La defunción, el alta
   * voluntaria y el traslado a otra unidad salen y la base lo cierra sola (con la nota de su tipo) y
   * avisa al jefe; no se pregunta (0593; 0602, Ángel, 6 dic).
   */
  prioritario?: boolean;
  /** Se pidió «Con foto» y aún no la tiene (1315): la base no lo deja como hecho al egresar. */
  sinSuFoto?: boolean;
}

/** Lo mínimo del paciente que ven todos los embudos (línea de lo ya resuelto). */
export interface PacienteSalida {
  estanciaId: string;
  nombre: string;
  cama: string | null;
  /** La cama es de otro servicio (0151). */
  camaAjena: boolean;
  /** Con quién tiene anotada la misma cama (1376): se corrige cambiando de cama a uno. */
  comparteCama?: string | null;
  /** Fuera de la unidad sin cama (0191): la cama que se liberó, o "" si no tenía. */
  fueraSinCama?: string | null;
  /** Espera cama (0193, 0410): «en urgencias (Pasillo 1)», «en recuperación» y desde cuándo. */
  espera?: { lugar: string; desde: string; aproximada?: boolean | null } | null;
  diagnostico: string;
  /** El que se ve (puede ser «Completar protocolo»). */
  estado: EstadoVisible;
  estadoMotivo: string | null;
  /** El motivo escrito, para corregirlo en «Actualizar hoy» (1431); null si no hay. */
  motivo?: MotivoPorCorregir | null;
  /** Los que guarda la base, no los que se ven: con ellos se compara al guardar (1419). */
  estadoVisto: EstadoVisto;
  graveVisto: GraveVisto;
  /** Espacio de borradores de quien captura (`salidas:<persona>`). */
  espacio: string;
  /**
   * Protocolo prequirúrgico abierto y sin operarse (0421): para irse pide antes por qué se va sin
   * operarse (la base lo exige igual).
   */
  protocoloPendiente?: boolean;
  /**
   * Una revaloración espera a que mejore (pendiente «en condiciones» abierto): «Actualizar hoy»
   * ofrece «Ya está en condiciones de revalorar». El texto dice qué pasa al elegirla.
   */
  esperaCondiciones?: string | null;
  /**
   * Pendientes vivos que no son del protocolo, en texto (Ángel, 4 dic): con alguno, «Ya puede
   * irse» avisa «Este paciente todavía tiene pendientes» y los muestra en lugar de guardarse.
   */
  pendientesVivos?: readonly string[];
}

/** Quién es y dónde está: lo que dice la línea de arriba del embudo. */
export type IdentidadSalida = Pick<
  PacienteSalida,
  "estanciaId" | "nombre" | "cama" | "camaAjena" | "fueraSinCama" | "espera" | "diagnostico"
>;

export interface ContextoEgreso {
  estado: EstadoVisible;
  ambulanciaSugerida: boolean;
  /** "Fractura de cadera" para la línea "Sugerido por su diagnóstico". */
  diagnostico: string;
  pendientes: readonly PendienteParaEgreso[];
  /** Lista de unidades de destino del jefe (egreso por traslado). */
  unidadesDestino?: readonly string[];
  /** Ingreso a piso (ISO): la hora del egreso no puede ser anterior. */
  ingresoEn?: string;
  /** Reloj del embudo (al abrirlo): las horas relativas y «Ahora» salen de aquí. */
  ahora?: Date;
  /** Zona de la unidad: en ella se cuentan hoy, ayer y antier. */
  zona?: string | null;
  /** Protocolo prequirúrgico abierto y sin operarse (candado de alta, 0421). */
  protocoloPendiente?: boolean;
  /**
   * Entrada directa con el tipo ya elegido («Alta voluntaria» del menú «Más», 0421; «Pasa a su
   * cargo» de otro servicio, 0556).
   */
  tipoInicial?: TipoEgresoInicial | null;
  /** Pasa a otro servicio: catálogo de interconsultas (vacío: los de fábrica). */
  servicios?: readonly string[];
  /** Su cama de ahora («Se queda en su cama»). */
  camaActual?: string | null;
  /** Pasa a su cargo: el servicio ya elegido (el del manejo conjunto o el de la ruta). */
  servicioInicial?: string | null;
  /**
   * «Ya se fue» de una alta demorada guardada (p20, `?se_fue=1`): la ambulancia ya estuvo; no se
   * vuelve a preguntar «¿Ya está la ambulancia?». El resto del embudo, incluida la hora, igual.
   */
  yaSeFue?: boolean;
  /** Ya se dijo que se va en ambulancia y la espera (1475); vale aunque el motivo se pregunte otra vez. */
  ambulanciaPedida?: boolean;
}

/** Cómo se va, mientras no se diga otra cosa: lo que ya se dijo manda sobre lo que sugiere su diagnóstico. */
export const medioSugerido = (
  c: Pick<ContextoEgreso, "ambulanciaSugerida" | "ambulanciaPedida" | "yaSeFue">,
): MedioEgreso =>
  c.yaSeFue || c.ambulanciaPedida || c.ambulanciaSugerida ? "ambulancia" : "propios_medios";

/** ¿Se pregunta «¿Ya está la ambulancia?»? Solo si se va en ambulancia y no viene de «Ya se fue». */
export const preguntaAmbulancia = (a: Respuestas, c: Pick<ContextoEgreso, "yaSeFue">) =>
  a.medio === "ambulancia" && !c.yaSeFue;

/**
 * Tipos de egreso que se abren ya elegidos desde otra acción. Defunción (y alta voluntaria y
 * traslado): también desde el aviso «No puede salir del censo» de un prioritario abierto (0593,
 * 0602), los egresos que no esperan.
 */
export type TipoEgresoInicial = "alta_voluntaria" | "traslado" | "cambio_servicio" | "defuncion";
export const TIPOS_EGRESO_INICIAL: readonly TipoEgresoInicial[] = [
  "alta_voluntaria",
  "traslado",
  "cambio_servicio",
  "defuncion",
];

/**
 * Egresos que no esperan a un prioritario del jefe abierto (Ángel, 6 dic: «Alta voluntaria también
 * debe permitir, así como defunción, y en caso de traslado a otra unidad también; […] no son cosas
 * que podamos decidir nosotros directamente»). Alta y cambio de servicio, no (0593, 0602).
 */
export const EGRESOS_PESE_AL_PRIORITARIO: readonly TipoEgresoInicial[] = [
  "defuncion",
  "alta_voluntaria",
  "traslado",
];

/** ¿Este tipo de egreso sale aunque haya un prioritario del jefe abierto? */
export function salePeseAlPrioritario(tipo: string | null | undefined): boolean {
  return EGRESOS_PESE_AL_PRIORITARIO.some((t) => t === tipo);
}

/** Cómo cierra la base el prioritario de quien sale por ese tipo (0602; la defunción, 0593). */
export function notaPrioritarioAlEgreso(tipo: string | null | undefined): string | null {
  if (tipo === "defuncion") return "ya no aplica (defunción)";
  if (tipo === "alta_voluntaria") return "no se completó (alta voluntaria)";
  if (tipo === "traslado") return "no se completó (traslado a otra unidad)";
  return null;
}

/**
 * ¿Este egreso cierra el protocolo como «se va sin operarse»? Alta voluntaria y traslado, sí (su
 * tipo es el motivo); alta, cuando se eligió «manejo conservador». Devuelve el motivo o null.
 */
export function sinCirugiaDelEgreso(a: Respuestas, c: ContextoEgreso): MotivoSinCirugia | null {
  if (!c.protocoloPendiente) return null;
  if (a.tipo === "alta_voluntaria" || a.tipo === "traslado") return a.tipo;
  // «Manejo conservador», o lo que se eligió en la alerta de la cirugía programada (1475).
  if (a.tipo === "alta" && esMotivoSinCirugia(a.sin_cirugia) && !egresoPorMotivo(a.sin_cirugia))
    return a.sin_cirugia;
  return null;
}

/**
 * Pendientes que pregunta el egreso: sin los del protocolo si se cierran por «sin operarse», y sin
 * los prioritarios en la defunción, el alta voluntaria y el traslado (la base los cierra sola, 0593,
 * 0602).
 */
export function pendientesDelEgreso(
  a: Respuestas,
  c: ContextoEgreso,
): readonly PendienteParaEgreso[] {
  const sinProtocolo = sinCirugiaDelEgreso(a, c);
  return c.pendientes.filter(
    (p) => !(sinProtocolo && p.protocolo) && !(salePeseAlPrioritario(a.tipo) && p.prioritario),
  );
}

/** Hora del egreso: «Ahora» por omisión (no se pregunta; se corrige desde el resumen). */
export const AHORA_EGRESO = "ahora";

/**
 * Tipo de egreso precargado: el paciente ya está para irse (el tipo es Alta y no se pregunta). La
 * hora va siempre precargada en «Ahora»: el caso común no suma toques.
 */
export function egresoPrecargado(
  estado: EstadoVisible,
  /** Entrada directa con el tipo ya elegido (p. ej. «Alta voluntaria» del menú «Más»). */
  tipo?: TipoEgresoInicial | null,
  /** Pasa a su cargo: el servicio ya se sabe (el del manejo conjunto, o el elegido). */
  servicio?: string | null,
): Respuestas {
  if (tipo === "cambio_servicio" && servicio?.trim())
    return { tipo, cs: servicio.trim(), hora: AHORA_EGRESO };
  if (tipo) return { tipo, hora: AHORA_EGRESO };
  return ["listo_para_alta", "alta_demorada", "prealta"].includes(estado)
    ? { tipo: "alta", hora: AHORA_EGRESO }
    : { hora: AHORA_EGRESO };
}

/**
 * Egreso corto (entrevista del 2-dic, punto 7): un listo para alta (o alta demorada) que se va de
 * alta, con el tipo que ya venía puesto, guarda al contestar la última pregunta, sin «Revisa y
 * confirma»; «Deshacer» va en la barra «Sigue» (la base deshace el egreso hasta el corte). Si se
 * cambia el tipo (defunción, traslado, voluntaria) o el paciente no estaba listo, queda la revisión.
 */
export function egresoSinRevision(
  estado: EstadoVisible,
  precargado: Respuestas,
  a: Respuestas,
): boolean {
  return (
    (estado === "listo_para_alta" || estado === "alta_demorada") &&
    precargado.tipo === "alta" &&
    a.tipo === "alta"
  );
}

/** "hoy 05:30" / "ayer 23:50" / "antier 23:50" / "27/11 23:50" (zona de la unidad) para el resumen. */
export function textoHoraEgreso(iso: string, ahora: Date, zona?: string | null): string {
  const pared = paredEnZona(new Date(iso), zona);
  const dia = pared.slice(0, 10);
  const hhmm = pared.slice(11, 16);
  const [hoy, ayer, antier] = diasHaciaAtras(ahora, zona);
  if (dia === hoy) return `hoy ${hhmm}`;
  if (dia === ayer) return `ayer ${hhmm}`;
  if (dia === antier) return `antier ${hhmm}`;
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)} ${hhmm}`;
}

/** Hoy, ayer y antier (AAAA-MM-DD, calendario de la unidad). */
function diasHaciaAtras(ahora: Date, zona?: string | null): [string, string, string] {
  const hoy = fechaEnZona(ahora, zona);
  const menos = (n: number) =>
    new Date(Date.parse(`${hoy}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  return [hoy, menos(1), menos(2)];
}

/**
 * Días que ofrece «Otra hora» (hasta 72 h atrás, decisión del dueño): hoy, ayer y antier, sin los
 * que terminaron antes del ingreso. Con uno solo (ingresó hoy) no se pregunta el día.
 */
export function diasDelEgreso(
  ahora: Date,
  ingresoEn?: string,
  zona?: string | null,
): { valor: string; titulo: string; descripcion: string }[] {
  const ingreso = ingresoEn ? fechaEnZona(new Date(ingresoEn), zona) : "";
  return diasHaciaAtras(ahora, zona)
    .map((dia, i) => ({
      valor: dia,
      titulo: NOMBRE_DIA[i],
      descripcion: new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    }))
    .filter((d) => d.valor >= ingreso);
}

/**
 * El día de «Otra hora». Si no se preguntó (solo podía ser hoy) y con la hora ya escrita pasó la
 * medianoche, es el único día en que esa hora sirve; `null` si hay que preguntarlo.
 */
export function diaElegido(
  a: Respuestas,
  ahora: Date,
  zona?: string | null,
  ingresoEn?: string,
): string | null {
  if (a.hora_dia) return a.hora_dia;
  const dias = diasDelEgreso(ahora, ingresoEn, zona);
  if (dias.length <= 1) return fechaEnZona(ahora, zona);
  const sirven = dias.filter(
    (d) => !motivoHoraEgreso(horaDelDia(d.valor, a.hora_txt ?? "", zona), ahora, ingresoEn, zona),
  );
  return sirven.length === 1 ? sirven[0].valor : null;
}

/** «Otra hora»: el día elegido + "HH:MM" escrita (zona de la unidad) → instante; null si no es válida. */
export function horaDelDia(dia: string, hhmm: string, zona?: string | null): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return instanteDePared(dia, `${m[1]}:${m[2]}`, zona);
}

/**
 * Por qué la hora escrita no sirve (la base dice lo mismo): futura, anterior al ingreso o de hace
 * más de 72 h. null si sirve.
 */
export function motivoHoraEgreso(
  t: Date | null,
  ahora: Date,
  ingresoEn?: string,
  zona?: string | null,
): string | null {
  if (!t) return "Escribe la hora (HH:MM).";
  if (t.getTime() > ahora.getTime()) return "Esa hora todavía no pasa: nunca una hora futura.";
  if (ingresoEn && t.getTime() < Date.parse(ingresoEn))
    return `Es anterior al ingreso (${textoHoraEgreso(ingresoEn, ahora, zona)}).`;
  if (ahora.getTime() - t.getTime() > 72 * 3_600_000)
    return "No puede ser de hace más de 72 horas.";
  return null;
}

/** Instante declarado (ISO) o null si es «Ahora» (la base pone la hora del servidor). */
export function egresoDeclarado(
  a: Respuestas,
  ahora: Date,
  zona?: string | null,
  ingresoEn?: string,
): string | null {
  if (!a.hora || a.hora === AHORA_EGRESO) return null;
  if (a.hora === OTRA) {
    const dia = diaElegido(a, ahora, zona, ingresoEn);
    return dia ? (horaDelDia(dia, a.hora_txt ?? "", zona)?.toISOString() ?? null) : null;
  }
  return a.hora;
}

/**
 * "Fractura de cadera" → "fractura de cadera" dentro de una frase. Siglas ("VPO") y claves CIE-10
 * ("S52.5 - Fractura…": letra y dígito) se dejan como van (defecto D2 de la mesa de Piso).
 */
export const minusculaInicial = (s: string) =>
  /^[A-ZÁÉÍÓÚÑ]{2}|^[A-Z]\d/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);

/** La cama a donde pasa (egreso por cambio de servicio); null si no se sabe. */
export function camaDestinoElegida(
  a: Respuestas,
  c: Pick<ContextoEgreso, "camaActual">,
): string | null {
  if (a.cc === "misma") return c.camaActual?.trim().toUpperCase() || null;
  if (a.cc === OTRA) {
    const t = a.cc_txt;
    return t && t !== DESPUES && t.trim() ? t.trim().toUpperCase() : null;
  }
  return null;
}

export interface PlanEgreso {
  tipo: TipoEgreso;
  medio?: MedioEgreso;
  ambulancia?: "disponible" | "solicitada" | "no_solicitada";
  pendientes?: "resueltos" | "no_aplican" | "uno_por_uno";
  decisiones?: { pendienteId: string; decision: DecisionPendiente }[];
  /** Traslado: unidad de destino. Pasa a otro servicio: el servicio que lo recibe. */
  destino?: string;
  /** Pasa a otro servicio: su cama allá (null: «No sé la cama»). */
  cama?: string | null;
  /** Hora declarada del egreso (ISO); sin ella, «Ahora» (la hora del servidor). */
  egresoEn?: string;
  /** Se va sin operarse con el protocolo abierto: se cierra antes de egresar (0421). */
  sinCirugia?: MotivoSinCirugia;
  /** Su cirugía programada: el motivo y lo que se veía de ella (1475). Sin ella: no se veía ninguna. */
  cirugia?: CirugiaDelPlan;
}

export function planEgreso(a: Respuestas, c: ContextoEgreso): PlanEgreso {
  const tipo = a.tipo as TipoEgreso;
  const def = tipo === "defuncion";
  const pend = a.pend as PlanEgreso["pendientes"];
  const pendientes = pendientesDelEgreso(a, c);
  return {
    tipo,
    sinCirugia: sinCirugiaDelEgreso(a, c) ?? undefined,
    medio: def ? undefined : (a.medio as MedioEgreso | undefined),
    ambulancia:
      !def && a.medio === "ambulancia"
        ? c.yaSeFue
          ? "disponible"
          : (a.amb as PlanEgreso["ambulancia"])
        : undefined,
    pendientes: pendientes.length ? pend : undefined,
    decisiones:
      pend === "uno_por_uno"
        ? pendientes
            .filter((p) => a[`pi_${p.id}`])
            .map((p) => ({ pendienteId: p.id, decision: a[`pi_${p.id}`] as DecisionPendiente }))
        : undefined,
    destino:
      tipo === "traslado"
        ? destinoElegido(a)
        : tipo === "cambio_servicio"
          ? valor(a, "cs")
          : undefined,
    cama: tipo === "cambio_servicio" ? camaDestinoElegida(a, c) : undefined,
    egresoEn: egresoDeclarado(a, c.ahora ?? ahoraDelServidor(), c.zona, c.ingresoEn) ?? undefined,
  };
}

/** Con ambulancia que aún no está, la base NO egresa: queda en alta demorada. */
export const egresaDeVerdad = (p: PlanEgreso) =>
  p.tipo === "defuncion" || p.medio !== "ambulancia" || p.ambulancia === "disponible";

export function textoConfirmarEgreso(a: Respuestas): string {
  if (a.tipo === "defuncion") return "Registrar defunción";
  if (a.tipo === "cambio_servicio") return `Egresar · pasa a ${valor(a, "cs") ?? "otro servicio"}`;
  return `Egresar · ${a.tipo === "traslado" ? "Traslado" : (ETIQUETA_EGRESO[a.tipo as TipoEgreso] ?? "")}`;
}

export const textoMedio = (m: MedioEgreso) => ETIQUETA_MEDIO_EGRESO[m];

// ── Alta demorada, actualizar hoy, grave, cama ─────────────────────────────────
export const CAUSAS_ALTA_DEMORADA = [
  // Un solo texto con el egreso (1126); lo guardado como «Sin ambulancia para traslado» se lee igual.
  { valor: CAUSA_SIN_AMBULANCIA, titulo: "Sin ambulancia", icono: "ambulancia" },
  { valor: "Papeleo", titulo: "Papeleo", icono: "documento" },
  { valor: "Familiar no llega", titulo: "Familiar no llega", icono: "persona" },
  { valor: "Espera de material", titulo: "Espera de material", icono: "capas" },
] as const;

// ── Candado de alta: ¿por qué se va sin operarse? (0421; Ángel, 3 dic) ────────
/**
 * Con el protocolo prequirúrgico abierto y sin operarse, ningún camino a «ya puede irse» avanza
 * sin elegir por qué: la base lo rechaza (disparador app.candado_alta_sin_operarse) y la pantalla
 * lo pregunta antes. Al elegir, app.fn_se_va_sin_operarse cierra el protocolo como «ya no aplica»
 * con ese motivo; alta voluntaria y traslado siguen al embudo de egreso con ese tipo.
 */
export type MotivoSinCirugia =
  | "manejo_conservador"
  | "alta_voluntaria"
  | "traslado"
  /** Los dos siguientes, solo desde la alerta de la cirugía programada (1475). */
  | "no_quiere"
  | "otra_causa";
export const MOTIVOS_SIN_CIRUGIA: readonly MotivoSinCirugia[] = [
  "manejo_conservador",
  "alta_voluntaria",
  "traslado",
  "no_quiere",
  "otra_causa",
];
export const esMotivoSinCirugia = (v: unknown): v is MotivoSinCirugia =>
  MOTIVOS_SIN_CIRUGIA.includes(v as MotivoSinCirugia);

/** Estados de salida (ya puede irse): «Actualizar hoy» no ofrece «Ya puede irse» y sí «Empeoró». */
export const ESTADOS_DE_SALIDA: readonly EstadoVisible[] = [
  "prealta",
  "listo_para_alta",
  "alta_demorada",
];

/** El motivo que lleva al embudo de egreso (alta voluntaria o traslado), o null. */
export function egresoPorMotivo(m: string | undefined): "alta_voluntaria" | "traslado" | null {
  return m === "alta_voluntaria" || m === "traslado" ? m : null;
}

export const ETIQUETA_SIN_CIRUGIA: Record<MotivoSinCirugia, string> = {
  manejo_conservador: "Manejo conservador (no se opera)",
  alta_voluntaria: "Alta voluntaria",
  traslado: "Traslado a otra unidad",
  no_quiere: "Ya no se quiere operar",
  otra_causa: "Otra causa",
};

// ── Actualizar hoy ─────────────────────────────────────────────────────────────
/** La opción «Ya está en condiciones de revalorar» (no es un valor de la actualización). */
export const EN_CONDICIONES = "en_condiciones";
/**
 * «Ver sus pendientes» (Ángel, 4 dic): «Ya puede irse» con pendientes vivos no se guarda; dice
 * «Este paciente todavía tiene pendientes», los muestra y lleva a cerrarlos o cancelarlos.
 */
export const VER_PENDIENTES = "ver_pendientes";

// ── Regresa a Ortopedia (con cama) ─────────────────────────────────────────────
export const MISMA = "__misma";

// ── ¿Requiere material de osteosíntesis? (0968) ───────────────────────────────
/**
 * ¿Se pregunta el material al quedar para cirugía? Solo si la estancia no lo tiene contestado
 * (`estancias.requiere_material`: true = Sí, false = No, null = sin contestar).
 */
export const preguntaMaterial = (contestado: boolean | null | undefined) => contestado == null;

export interface PlanDetencion {
  motivo: MotivoDetencion;
  texto?: string;
}

export function planDetencion(a: Respuestas, inmediata?: string): PlanDetencion {
  const motivo = (inmediata ?? a.motivo) as MotivoDetencion;
  return {
    motivo,
    texto:
      motivo === "piel_infeccion" || motivo === "otro"
        ? a.motivo_txt?.trim() || undefined
        : undefined,
  };
}

/** La cama elegida (null = en espera). */
export function camaElegida(a: Respuestas): string | null {
  if (a.c === "__espera") return null;
  return (valor(a, "c") ?? "").trim().toUpperCase() || null;
}

// ── Entrega de guardia: tarjeta de lectura ────────────────────────────────────
type FilaEntrega = FilaCenso & {
  salidas_guardia?: SalidaDeUnidad[];
  laboratorios_guardia?: { nombre: string; valor: string; unidad: string | null }[];
  cirugias_guardia?: CirugiaDeLaEntrega[];
  cirugia_guardia?: CirugiaDeLaEntrega;
  /** Sección «graves» (0330): las otras secciones donde estaría. */
  tambien?: SeccionEntrega[];
  /** Ya egresó (0969): sigue en la entrega de su guardia. */
  egreso?: { egreso_en: string; egreso_tipo: TipoEgreso } | null;
};

const sexoTexto = (s: "M" | "F" | null) =>
  s === "F" ? "Femenino" : s === "M" ? "Masculino" : "Paciente";
const fmt1 = (v: number) => v.toFixed(1);

function hora(iso: string, zona?: string | null): string {
  return paredEnZona(new Date(iso), zona).slice(11, 16);
}

function diagnosticoDe(f: FilaCenso): string {
  return formatoDiagnostico(f.diagnostico, "diagnóstico sin capturar");
}

const PROTOCOLO: TipoPendiente[] = [
  "labs_prequirurgicos",
  "labs_tomados",
  "tomar_tsh",
  "ecg",
  "rx_lesion",
  "rx_torax",
  "vpo",
  "vpa",
];
const FALTA_CORTO: Partial<Record<TipoPendiente, string>> = {
  labs_prequirurgicos: "laboratorios prequirúrgicos",
  labs_tomados: "resultado de laboratorios",
  tomar_tsh: "TSH",
  ecg: "ECG",
  rx_lesion: "radiografía de la lesión",
  rx_torax: "tele de tórax",
  vpo: "VPO",
  vpa: "VPA",
};

/** Trae radiografía anotada al ingreso, pero su renglón del protocolo sigue sin marcar. */
function rxDelIngresoSinMarcar(f: FilaCenso): boolean {
  return (
    f.estudios_imagen.includes("radiografia") && f.pendientes.some((x) => x.tipo === "rx_lesion")
  );
}

function tieneTexto(f: FilaCenso): string {
  const l = f.labs;
  const t: string[] = [];
  if (l.hb) t.push(`Hb ${fmt1(l.hb.valor)}`);
  if (l.tp) t.push(`TP ${fmt1(l.tp.valor)} s`);
  if (l.plaquetas) t.push(`plaquetas ${Math.round(l.plaquetas.valor / 1000)} mil`);
  if (l.glucosa) t.push(`glucosa ${Math.round(l.glucosa.valor)}`);
  if (l.tsh) t.push(`TSH ${l.tsh.valor.toFixed(2)}`);
  const e: string[] = [];
  // D13: «Rx» anotada al ingreso con «radiografía de la lesión» todavía abierta se decía dos veces
  // («Tiene: Rx» y «Le falta: radiografía de la lesión»). Mientras su pendiente siga abierto, la
  // radiografía va solo en «Le falta», con la aclaración (rxPorMarcar).
  const rxPorMarcar = rxDelIngresoSinMarcar(f);
  if (f.estudios_imagen.length)
    e.push(
      ...f.estudios_imagen
        .filter((x) => !(rxPorMarcar && x === "radiografia"))
        .map((x) => (x === "radiografia" ? "Rx" : x.toUpperCase())),
    );
  const res = {
    apto: "apta",
    apto_con_recomendaciones: "apta con recomendaciones",
    no_apto: "no apta",
  } as const;
  if (f.valoraciones.vpo) e.push(`VPO ${res[f.valoraciones.vpo.resultado]}`);
  if (f.valoraciones.vpa) e.push(`VPA ${res[f.valoraciones.vpa.resultado]}`);
  return [t.join(", "), e.join(", ")].filter(Boolean).join("; ");
}

/** «Lado por confirmar. Tratante por elegir.» (o nada). */
function parrafoPorCompletar(f: FilaCenso): string[] {
  const avisos = avisosDelIngreso(faltanDelIngreso(f));
  return avisos.length ? [`${avisos.join(". ")}.`] : [];
}

/** Con qué hora y zona se dicen «hoy», «ayer» y las horas de la entrega. */
export interface RelojEntrega {
  ahora: Date;
  zona?: string | null;
}

/**
 * Párrafos de la tarjeta de lectura (se leen en voz alta), según la sección. Generados de los
 * datos del paciente; la primera línea es sexo y edad.
 */
export function parrafosEntrega(
  f: FilaEntrega,
  seccion: SeccionEntrega,
  reloj: RelojEntrega = { ahora: ahoraDelServidor() },
): string[] {
  const { ahora, zona } = reloj;
  if (seccion === "graves") return parrafosGrave(f, reloj);
  const p: string[] = [`${sexoTexto(f.paciente.sexo)} de ${f.paciente.edad} años.`];
  // «Lado por confirmar. Tratante por elegir.»: no son pendientes; si no se dicen aquí, se pierden.
  p.push(...parrafoPorCompletar(f));
  // Ya egresó (0969): es de esta guardia aunque ya no esté en el censo; se dice primero.
  const egreso = f.egreso ?? null;
  if (egreso)
    p.push(
      `Ya egresó (${(ETIQUETA_EGRESO[egreso.egreso_tipo] ?? "egreso").toLowerCase()}) ${cuando(egreso.egreso_en, ahora, zona)}.`,
    );
  // Espera cama (0193, 0410): dónde y desde cuándo, primero (es lo que el que recibe debe resolver).
  if (f.espera_cama)
    p.push(
      `Espera cama ${dondeEspera(f.espera_cama)} desde ${horaCorta(f.espera_cama.desde, ahora, zona).replace(/^(\d)/, "las $1")}${f.espera_cama.aproximada ? ", hora aproximada del ingreso" : ""} (${tiempoEsperaDe(f.espera_cama)}).`,
    );
  // Fuera de la unidad: se dice primero (con su cama apartada, o sin cama si se liberó).
  if (f.fuera)
    p.push(
      `Está fuera de la unidad: ${minusculaInicial(queYDonde(f.fuera))}, desde ${horaCorta(f.fuera.salio_en, ahora, zona).replace(/^(\d)/, "las $1")}${fueraSinCama(f) ? ", sin cama" : ""}.`,
    );
  // Manejo conjunto (0556): la marca se dice siempre (no es un pendiente).
  if (f.manejo_conjunto) {
    const motivo = motivoManejoConjunto(f.manejo_conjunto);
    p.push(
      `En manejo conjunto con ${f.manejo_conjunto.servicio}${motivo ? ` (${minusculaInicial(motivo)})` : ""}.`,
    );
  }
  const pend = f.pendientes;
  const otros = pend
    .filter((x) => !PROTOCOLO.includes(x.tipo))
    .map((x) => minusculaInicial(textoPendiente(x)));
  const dx = minusculaInicial(diagnosticoDe(f));
  if (seccion === "ingresos") {
    p.push(
      `Ingresó por ${ETIQUETA_VIA[f.via_ingreso].toLowerCase()} a las ${hora(f.ingreso_en, zona)} con ${dx}.`,
    );
    if (camaAjena(f)) {
      const servicio =
        f.manejo_conjunto?.servicio ??
        (f.via_ingreso === "otro_servicio" ? f.via_ingreso_detalle : null);
      p.push(
        f.cama
          ? `Está en la cama ${f.cama}${servicio ? ` de ${servicio}` : " de otro servicio"}.`
          : `Está en ${servicio ?? "otro servicio"}; falta anotar su cama.`,
      );
    }
    if (f.manejo_inicial) p.push(`${f.manejo_inicial.replace(/\.$/, "")}.`);
    if (f.tratamiento_requerido) p.push(`${f.tratamiento_requerido.replace(/\.$/, "")}.`);
    const ti = tieneTexto(f);
    if (ti) p.push(`Tiene: ${ti}.`);
    const falta = pend
      .filter((x) => PROTOCOLO.includes(x.tipo))
      .map((x) =>
        x.tipo === "rx_lesion" && rxDelIngresoSinMarcar(f)
          ? "marcar la radiografía de la lesión (la trae del ingreso)"
          : (FALTA_CORTO[x.tipo] ?? textoPendiente(x)),
      );
    if (falta.length) p.push(`Le falta: ${falta.join(", ")}.`);
    else if (f.requiere_protocolo === false) p.push("No requiere protocolo prequirúrgico.");
    if (otros.length) p.push(`Pendiente: ${otros.join(", ")}.`);
  } else if (seccion === "posoperados" || seccion === "por_operar") {
    // Todas las de la guardia, en orden de entrada (Ángel, 26 dic; 1403): cada una con lo suyo. Sin
    // ninguna, ingresó ya operado y su cirugía no está registrada: lo que diga el censo.
    const cirugias = f.cirugias_guardia ?? (f.cirugia_guardia ? [f.cirugia_guardia] : []);
    if (!cirugias.length) p.push(...parrafosCirugia(null, f.cirugia, reloj));
    for (const c of cirugias) p.push(...parrafosCirugia(c, f.cirugia, reloj));
    const s = f.cirugia?.salida;
    // La que no se ha cerrado todavía no tiene salida que marcar.
    if (s || (!egreso && !sinCerrar(f)))
      p.push(
        s
          ? `Salida: ${s.salida === "en_evolucion" ? "en evolución" : s.salida}${s.motivo ? ` (${minusculaInicial(s.motivo)})` : ""}.`
          : "Falta marcar su salida.",
      );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "programados") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      `Se opera hoy${f.cirugia?.procedimiento ? `: ${minusculaInicial(formatoProcedimiento({ cie9: f.cirugia.procedimiento_cie9, texto: f.cirugia.procedimiento }))}` : ""}.`,
    );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "altas") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push("Amaneció en alta: ya puede irse.");
    p.push(
      pend.length
        ? `Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`
        : "Sin pendientes.",
    );
  } else if (seccion === "prealtas") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      egreso
        ? "Estuvo en prealta en la guardia."
        : f.prealta_hasta
          ? `Evoluciona bien; probablemente se va ${cuando(f.prealta_hasta, ahora, zona)}.`
          : "Evoluciona bien; probablemente se va en menos de 24 h.",
    );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "fuera") {
    p.push(`${diagnosticoDe(f)}.`);
    if (f.fuera)
      p.push(
        `Lleva fuera ${duracionCorta(f.fuera.salio_en, ahora)}; ${
          !fueraSinCama(f)
            ? "su cama sigue apartada"
            : f.fuera.cama_liberada
              ? `cama liberada (tenía la ${f.fuera.cama_liberada}): al volver hay que asignarle cama`
              : "no tiene cama: al volver hay que asignarle una"
        }.`,
      );
    for (const s of f.salidas_guardia ?? [])
      p.push(
        `Salió a ${minusculaInicial(queYDonde(s))} ${tramoSalida(s, reloj)}${s.cerrada_en ? ` (${duracionCorta(s.salio_en, s.cerrada_en)})` : ""}.`,
      );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "laboratorios") {
    p.push(`${diagnosticoDe(f)}.`);
    const labs = (f.laboratorios_guardia ?? []).map((l) => textoLaboratorio(l));
    p.push(labs.length ? `Laboratorios: ${labs.join("; ")}.` : "Sin laboratorios nuevos.");
  } else {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      `Ya puede irse; sigue en piso: ${minusculaInicial(f.estado_motivo ?? "causa no médica")}.`,
    );
    const d = f.horas_alta_demorada === null ? 0 : Math.floor(f.horas_alta_demorada / 24);
    if (d > 0) p.push(`Lleva ${d} ${d === 1 ? "día-cama perdido" : "días-cama perdidos"}.`);
  }
  return p;
}

/** «ayer a las 14:20 en la sala 3»: cuándo entró y dónde. "" si no se sabe. */
function cuandoYDonde(c: CirugiaDeLaEntrega, { ahora, zona }: RelojEntrega): string {
  const en = c.entrada_quirofano;
  const ayer = en && sumarDias(fechaEnZona(new Date(en), zona), 1) === fechaEnZona(ahora, zona);
  return [
    en ? (ayer ? `ayer a las ${hora(en, zona)}` : cuando(en, ahora, zona)) : null,
    c.sala ? `en ${/sala|quir/i.test(c.sala) ? "" : "la sala "}${c.sala}` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Tiene cirugías de la guardia y ninguna se ha cerrado: está por operar, no operado. */
export const sinCerrar = (f: { cirugias_guardia?: CirugiaDeLaEntrega[] }): boolean =>
  !!f.cirugias_guardia?.length && f.cirugias_guardia.every((c) => c.sin_cerrar);

/** Una entrega ya la dijo y su cierre cambió después. */
const CORREGIDA = "Corregida después de entregarse";

/** «5 realizadas · 1 por operar»: las palabras de «Cómo va la guardia». */
export function cuentaDeCirugias(c: { realizadas: number; por_operar: number }): string {
  return (
    [
      c.realizadas ? `${c.realizadas} ${c.realizadas === 1 ? "realizada" : "realizadas"}` : null,
      c.por_operar ? `${c.por_operar} por operar` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Ninguna"
  );
}

/**
 * Por qué la cuenta es mayor que los renglones: «2 sin renglón: 1 programada que no ha entrado y 1 sin
 * hora». null si cada cirugía de la cuenta trae el suyo.
 */
export function cirugiasSinRenglon(
  e: Pick<EntregaDeGuardiaCrudo, "cirugias" | "cirugias_aparte" | "secciones">,
): string | null {
  if (!e.cirugias) return null;
  // Una misma cirugía cuenta una vez, aunque su paciente salga en dos secciones.
  const conRenglon = new Map(
    [
      ...e.secciones.flatMap((s) => s.pacientes.flatMap((p) => p.cirugias_guardia ?? [])),
      ...(e.cirugias_aparte ?? []).filter((c) => !c.guardia),
    ].map((c) => [c.cirugia_id, !!c.sin_cerrar]),
  );
  const abiertas = [...conRenglon.values()].filter(Boolean).length;
  const programadas = Math.max(0, e.cirugias.por_operar - abiertas);
  const sinHora = Math.max(0, e.cirugias.realizadas - (conRenglon.size - abiertas));
  if (!programadas && !sinHora) return null;
  const porQue = [
    programadas
      ? `${programadas} ${programadas === 1 ? "programada que no ha entrado" : "programadas que no han entrado"}`
      : null,
    sinHora ? `${sinHora} sin hora` : null,
  ]
    .filter(Boolean)
    .join(" y ");
  return `${programadas + sinHora} sin renglón: ${porQue}`;
}

/** Cómo salió: «Sin complicaciones; sangró 50 ml», la complicación escrita, o que sigue sin cierre. */
function comoSalio(c: CirugiaDeLaEntrega | null, sangro: number | null | undefined): string {
  if (c?.sin_cerrar) return "Falta registrar cómo terminó";
  const partes = [
    c?.paciente_estable === false ? "salió inestable" : null,
    c?.complicaciones
      ? `con complicaciones${c.complicaciones_texto ? `: ${minusculaInicial(c.complicaciones_texto.trim().replace(/\.$/, ""))}` : ""}`
      : null,
  ].filter((x) => x !== null);
  if (!partes.length) partes.push("sin complicaciones");
  if (sangro !== null && sangro !== undefined) partes.push(`sangró ${sangro} ml`);
  const t = partes.join("; ");
  return t[0].toUpperCase() + t.slice(1);
}

/** Una cirugía en la tarjeta de su paciente: cuándo, dónde, cuál, quién y cómo salió. */
function parrafosCirugia(
  c: CirugiaDeLaEntrega | null,
  delCenso: FilaCenso["cirugia"],
  reloj: RelojEntrega,
): string[] {
  // El procedimiento con su código (1137), como el diagnóstico.
  const proc = c?.procedimiento
    ? formatoProcedimiento({ cie9: c.procedimiento_cie9, texto: c.procedimiento })
    : delCenso?.procedimiento
      ? formatoProcedimiento({ cie9: delCenso.procedimiento_cie9, texto: delCenso.procedimiento })
      : "cirugía";
  return [
    `${c?.sin_cerrar ? "Entró a quirófano" : "Se operó"} ${(c && cuandoYDonde(c, reloj)) || "ayer"}: ${minusculaInicial(proc)}${c?.cirujano ? ` (${c.cirujano})` : ""}.`,
    // Una cirugía dice su sangrado, nunca el de otra del mismo paciente.
    `${comoSalio(c, c ? c.sangrado_ml : delCenso?.sangrado_ml)}.`,
    ...(c?.corregida ? [`${CORREGIDA}.`] : []),
  ];
}

/** El renglón de una cirugía que no va en una tarjeta (1403): qué se operó y su detalle. */
export function renglonCirugiaAparte(
  c: CirugiaAparte,
  reloj: RelojEntrega,
): { procedimiento: string; detalle: string } {
  const cuandoFue = cuandoYDonde(c, reloj);
  return {
    procedimiento: c.procedimiento
      ? formatoProcedimiento({ cie9: c.procedimiento_cie9, texto: c.procedimiento })
      : "Cirugía",
    detalle: [
      c.corregida ? CORREGIDA : null,
      cuandoFue && cuandoFue[0].toUpperCase() + cuandoFue.slice(1),
      c.cirujano,
      comoSalio(c, c.sangrado_ml),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/**
 * Un grave (0330): sale una sola vez, en «Graves». Lo de cada sección donde también estaría
 * (ingreso, cirugía de la guardia, alta…), sin repetir renglones; si no cae en ninguna, su
 * diagnóstico y sus pendientes. Por qué está grave lo dice la línea roja de la tarjeta.
 */
function parrafosGrave(f: FilaEntrega, reloj: RelojEntrega): string[] {
  // El motivo de gravedad ya va en rojo arriba del texto (y el chip «Grave»): no se repite.
  const p: string[] = [`${sexoTexto(f.paciente.sexo)} de ${f.paciente.edad} años.`];
  const tambien = (f.tambien ?? []).filter((s) => s !== "graves");
  if (!tambien.length) {
    p.push(...parrafoPorCompletar(f));
    p.push(`${diagnosticoDe(f)}.`);
    if (f.espera_cama)
      p.push(`Espera cama ${dondeEspera(f.espera_cama)} (${tiempoEsperaDe(f.espera_cama)}).`);
    if (f.fuera)
      p.push(
        `Está fuera de la unidad: ${minusculaInicial(queYDonde(f.fuera))}${fueraSinCama(f) ? ", sin cama" : ""}.`,
      );
    if (f.pendientes.length)
      p.push(
        `Pendiente: ${f.pendientes.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`,
      );
    return p;
  }
  const dx = diagnosticoDe(f).toLowerCase();
  const vistos = new Set(p);
  for (const s of tambien) {
    // Contra lo que ya dijeron las otras secciones: dos cirugías que salieron igual se dicen las dos.
    const deEsta: string[] = [];
    for (const t of parrafosEntrega(f, s, reloj).slice(1)) {
      // El diagnóstico solo, si otro renglón ya lo dijo (p. ej. «Ingresó … con S72.3 - …»).
      const soloDx = t.toLowerCase() === `${dx}.`;
      if (vistos.has(t) || (soloDx && p.some((x) => x.toLowerCase().includes(dx)))) continue;
      deEsta.push(t);
      p.push(t);
    }
    deEsta.forEach((t) => vistos.add(t));
  }
  return p;
}

/** "de 10:30 a 12:45" (o "de ayer 23:40 a 01:10"). */
function tramoSalida(s: SalidaDeUnidad, { ahora, zona }: RelojEntrega): string {
  const a = horaCorta(s.salio_en, ahora, zona);
  return s.cerrada_en ? `de ${a} a ${horaCorta(s.cerrada_en, ahora, zona)}` : `desde ${a}`;
}

/** "hoy a las 14:20" · "mañana a las 08:00" · "el 2 dic a las 08:00" (zona de la unidad). */
export function cuando(iso: string, ahora = ahoraDelServidor(), zona?: string | null): string {
  const d = new Date(iso);
  const h = hora(iso, zona);
  const dia = fechaEnZona(d, zona);
  const hoy = fechaEnZona(ahora, zona);
  if (dia === hoy) return `hoy a las ${h}`;
  if (dia === sumarDias(hoy, 1)) return `mañana a las ${h}`;
  return `el ${new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })} a las ${h}`;
}
