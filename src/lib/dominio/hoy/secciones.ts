/**
 * Secciones plegadas del Resumen de piso (S1; propuesta «Pase de visita, modo pendientes y
 * secciones plegadas», §5). Reglas puras: qué abre de fábrica, qué se recuerda en el aparato y,
 * para cada sección, su cuenta, su línea de resumen y si va en rojo.
 *
 * La línea se arma con las dos o tres cosas más importantes, de más a menos grave, separadas por
 * « · »; si hay algo urgente, va primero y la sección se pinta en rojo (punto, cuenta y línea).
 * Cada función recibe lo MISMO que pinta el contenido de su sección (las mismas listas ya armadas
 * en la pantalla), así la cuenta y la línea no pueden decir otra cosa que lo que hay adentro. Sin
 * reloj propio: el instante es el de la lectura (`generado_en`), nunca la hora del aparato.
 */
import { textoUmbral } from "../censo/antiguedad";
import { HORAS_SOLICITUD_ATORADA, solicitudAtorada } from "../censo/ciclo";
import { tiempoEsperaDe, type EsperaCama } from "../censo/espera";
import type { FilaCenso } from "../censo/fila";
import { estadoProgramar } from "../censo/recomendaciones";
import { paredEnZona } from "../fechas";

// ── Las secciones ─────────────────────────────────────────────────────────────

/** Las nueve secciones plegables, en el orden del teléfono (§5.2). */
export const SECCIONES_PLEGABLES = [
  "piso",
  "atencion",
  "listos",
  "les-falta",
  "manana",
  "programados",
  "salidas",
  "pendientes",
  "guardia",
] as const;

export type ClaveSeccion = (typeof SECCIONES_PLEGABLES)[number];

/**
 * Abiertas de fábrica: solo «El piso ahora» (los prioritarios del jefe no se pliegan nunca y la
 * tarjeta «Ahora» no es una sección). Las mismas para jefe, residente y médico de base.
 */
export const ABIERTAS_DE_FABRICA: ReadonlySet<ClaveSeccion> = new Set<ClaveSeccion>(["piso"]);

export const esClaveSeccion = (x: unknown): x is ClaveSeccion =>
  typeof x === "string" && (SECCIONES_PLEGABLES as readonly string[]).includes(x);

// ── Lo que cada quien deja abierto (en ese aparato) ───────────────────────────

/** Versión de lo guardado: si cambia la forma, lo viejo se ignora (vuelve de fábrica). */
export const VERSION_PLEGADO = 1;

/** Solo lo que la persona cambió respecto de fábrica: clave → abierta. */
export type PreferenciaPlegado = Partial<Record<ClaveSeccion, boolean>>;

/**
 * Clave del almacén del aparato, una por persona (como los borradores de los embudos): en la
 * computadora compartida cada quien tiene lo suyo. Sin persona, no se recuerda nada.
 */
export function claveAlmacenPlegado(usuario: string | null | undefined): string | null {
  return usuario ? `gd:hoy-secciones:${usuario}` : null;
}

/** Lo guardado, validado. Cualquier cosa rara (otra versión, JSON roto, claves viejas) se ignora. */
export function leerPreferencia(crudo: string | null | undefined): PreferenciaPlegado {
  if (!crudo) return {};
  try {
    const x = JSON.parse(crudo) as unknown;
    if (!x || typeof x !== "object") return {};
    const { v, abiertas } = x as { v?: unknown; abiertas?: unknown };
    if (v !== VERSION_PLEGADO || !abiertas || typeof abiertas !== "object") return {};
    const salida: PreferenciaPlegado = {};
    for (const [k, valor] of Object.entries(abiertas as Record<string, unknown>)) {
      if (esClaveSeccion(k) && typeof valor === "boolean") salida[k] = valor;
    }
    return salida;
  } catch {
    return {};
  }
}

/** ¿Está abierta? Lo que la persona eligió; si no eligió nada, de fábrica. */
export function estaAbierta(p: PreferenciaPlegado, clave: ClaveSeccion): boolean {
  return p[clave] ?? ABIERTAS_DE_FABRICA.has(clave);
}

/**
 * Cambia una sección y devuelve lo que se guarda: lo que coincide con fábrica no se anota (así
 * «como viene de fábrica» es simplemente nada guardado). null = no hay nada que guardar.
 */
export function cambiarPreferencia(
  p: PreferenciaPlegado,
  clave: ClaveSeccion,
  abierta: boolean,
): PreferenciaPlegado {
  const salida: PreferenciaPlegado = { ...p };
  if (abierta === ABIERTAS_DE_FABRICA.has(clave)) delete salida[clave];
  else salida[clave] = abierta;
  return salida;
}

/** ¿Difiere de fábrica? (para ofrecer «Volver a como viene de fábrica»). */
export const difiereDeFabrica = (p: PreferenciaPlegado) =>
  SECCIONES_PLEGABLES.some((c) => estaAbierta(p, c) !== ABIERTAS_DE_FABRICA.has(c));

export function escribirPreferencia(p: PreferenciaPlegado): string | null {
  return Object.keys(p).length ? JSON.stringify({ v: VERSION_PLEGADO, abiertas: p }) : null;
}

// ── El resumen de cada sección ────────────────────────────────────────────────

export interface ResumenSeccion {
  /** Lo que va en la pastilla: pacientes, renglones o la letra de la guardia. null = nada. */
  cuenta: string | null;
  /** Las partes de la línea, de más a menos grave (lo urgente primero). */
  partes: string[];
  /** Algo de adentro es urgente según la regla corta de la sección (§5.3). */
  rojo: boolean;
  /** Sin nada adentro: la sección no desaparece, se apaga. */
  vacia: boolean;
}

/** Cuántas partes caben en la línea (si no caben a lo ancho, se cortan en la segunda). */
export const PARTES_EN_LINEA = 3;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** La línea completa, con la primera letra en mayúscula. */
export function lineaDe(r: Pick<ResumenSeccion, "partes">): string {
  const t = r.partes.join(" · ");
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

/**
 * Arma la línea: primero lo rojo, luego lo demás; hasta `PARTES_EN_LINEA`. Del médico de base,
 * «· N son tus pacientes» siempre al final (le toma el último lugar).
 */
function armar(rojas: string[], grises: string[], tusPacientes = 0): string[] {
  const max = tusPacientes > 0 ? PARTES_EN_LINEA - 1 : PARTES_EN_LINEA;
  const partes = [...rojas, ...grises].slice(0, max);
  if (tusPacientes > 0)
    partes.push(tusPacientes === 1 ? "1 es tu paciente" : `${tusPacientes} son tus pacientes`);
  return partes;
}

const vacia = (texto: string): ResumenSeccion => ({
  cuenta: null,
  partes: [texto],
  rojo: false,
  vacia: true,
});

/** Cuántos de los pacientes de una lista (por estancia, sin repetir) son de quien mira. */
export function cuantosMios(
  estancias: Iterable<string | null | undefined>,
  mios: ReadonlySet<string> | null | undefined,
): number {
  if (!mios || mios.size === 0) return 0;
  const vistos = new Set<string>();
  for (const e of estancias) if (e && mios.has(e)) vistos.add(e);
  return vistos.size;
}

// ── El piso ahora ─────────────────────────────────────────────────────────────

export interface EntradaPiso {
  /** La cifra grande del contenido (carga real o pacientes). */
  pacientes: number;
  /** En cama propia del piso. */
  enPiso: number;
  /** Camas censables; null si la base no las dio. */
  camas: number | null;
  /** Esperando cama (todos los lugares), como la leyenda del contenido. */
  esperanCama: number;
  enOtroServicio: number;
  fuera: number;
  /** Los que esperan cama más del umbral, del que más lleva al que menos. */
  esperanMucho: Pick<EsperaCama, "desde" | "aproximada">[];
  umbralEspera: number;
  /** Instante de la lectura. */
  ahora: string;
}

/** «34 de 36 camas · 3 esperan cama»; rojo si alguien espera cama más del umbral. */
export function resumenPiso(e: EntradaPiso): ResumenSeccion {
  const rojas: string[] = [];
  if (e.esperanMucho.length === 1)
    rojas.push(`1 espera cama hace ${tiempoEsperaDe(e.esperanMucho[0], e.ahora)}`);
  else if (e.esperanMucho.length > 1)
    rojas.push(`${e.esperanMucho.length} esperan cama más de ${e.umbralEspera} h`);
  const grises = [
    e.camas ? `${e.enPiso} de ${e.camas} camas` : `${e.enPiso} en piso`,
    e.esperanCama ? plural(e.esperanCama, "espera cama", "esperan cama") : null,
    e.enOtroServicio ? `${e.enOtroServicio} en otro servicio` : null,
    e.fuera ? `${e.fuera} fuera de la unidad` : null,
  ].filter((x): x is string => Boolean(x));
  return {
    cuenta: String(e.pacientes),
    partes: armar(rojas, grises),
    rojo: rojas.length > 0,
    vacia: false,
  };
}

// ── Requiere atención ─────────────────────────────────────────────────────────

export type ClaveAtencion =
  | "entrega"
  | "graves"
  | "caderas"
  | "espera"
  | "fuera"
  | "falta"
  | "ayuno"
  | "nuevos"
  | "sin-actualizar";

export interface EntradaAtencion {
  /** «Toca entregar la guardia» (a quien le toca cerrarla, en la ventana); vencida = ya pasó el límite. */
  entrega: { vencida: boolean } | null;
  graves: number;
  caderas: number;
  /** Caderas que pasaron la meta (renglón en rojo). */
  caderasPasadas: number;
  /** Horas de la meta de cadera (48 de fábrica). */
  horasMetaCadera: number;
  esperanMucho: number;
  umbralEspera: number;
  fueraMucho: number;
  umbralFuera: number;
  /** Quienes faltan en la guardia de hoy (un renglón por persona). */
  faltan: number;
  sinAyuno: number;
  nuevos: number;
  delJefe: number;
  sinActualizar: number;
}

export interface RenglonDeAtencion {
  clave: ClaveAtencion;
  /** Renglones que ocupa en la lista (los que faltan en la guardia: uno por persona). */
  renglones: number;
  /** Lo que dice en la línea de resumen. */
  parte: string;
  /** Cuenta para la regla de rojo de la sección. */
  rojo: boolean;
}

/**
 * Los renglones de «Requiere atención», en el orden en que se pintan (lo más urgente arriba). La
 * pantalla pinta EXACTAMENTE estos: la cuenta y la línea salen de la misma lista.
 */
export function renglonesDeAtencion(e: EntradaAtencion): RenglonDeAtencion[] {
  const r: RenglonDeAtencion[] = [];
  if (e.entrega)
    r.push({
      clave: "entrega",
      renglones: 1,
      parte: e.entrega.vencida ? "entrega de guardia vencida" : "toca entregar la guardia",
      rojo: e.entrega.vencida,
    });
  if (e.graves > 0)
    r.push({
      clave: "graves",
      renglones: 1,
      parte: plural(e.graves, "grave", "graves"),
      rojo: true,
    });
  if (e.caderas > 0)
    r.push({
      clave: "caderas",
      renglones: 1,
      parte:
        e.caderasPasadas > 0
          ? `${plural(e.caderasPasadas, "cadera pasa", "caderas pasan")} de ${e.horasMetaCadera} h`
          : plural(e.caderas, "cadera espera cirugía", "caderas esperan cirugía"),
      rojo: e.caderasPasadas > 0,
    });
  if (e.esperanMucho > 0)
    r.push({
      clave: "espera",
      renglones: 1,
      parte: `${plural(e.esperanMucho, "espera", "esperan")} cama más de ${e.umbralEspera} h`,
      rojo: true,
    });
  if (e.fueraMucho > 0)
    r.push({
      clave: "fuera",
      renglones: 1,
      parte: `${e.fueraMucho} fuera de la unidad más de ${e.umbralFuera} h`,
      rojo: true,
    });
  if (e.faltan > 0)
    r.push({
      clave: "falta",
      renglones: e.faltan,
      parte: `${plural(e.faltan, "falta", "faltan")} en la guardia`,
      rojo: false,
    });
  if (e.sinAyuno > 0)
    r.push({
      clave: "ayuno",
      renglones: 1,
      parte: `${e.sinAyuno} sin ayuno indicado`,
      rojo: false,
    });
  if (e.nuevos + e.delJefe > 0)
    r.push({
      clave: "nuevos",
      renglones: 1,
      parte: e.nuevos
        ? `${plural(e.nuevos, "pendiente nuevo", "pendientes nuevos")}${e.delJefe ? ` (${e.delJefe} del jefe)` : ""}`
        : `${e.delJefe} del jefe`,
      rojo: false,
    });
  if (e.sinActualizar > 0)
    r.push({
      clave: "sin-actualizar",
      renglones: 1,
      parte: `${e.sinActualizar} sin actualizar hoy`,
      rojo: false,
    });
  return r;
}

/**
 * «4 graves · 3 caderas pasan de 48 h»: cuenta = renglones de la lista; rojo si hay graves,
 * caderas pasadas de la meta, espera de cama o salida de la unidad pasadas del umbral, o la
 * entrega vencida.
 */
export function resumenAtencion(
  renglones: readonly RenglonDeAtencion[],
  tusPacientes = 0,
): ResumenSeccion {
  if (renglones.length === 0) return vacia("Nada requiere atención");
  const rojas = renglones.filter((x) => x.rojo).map((x) => x.parte);
  const grises = renglones.filter((x) => !x.rojo).map((x) => x.parte);
  return {
    cuenta: String(renglones.reduce((s, x) => s + x.renglones, 0)),
    partes: armar(rojas, grises, tusPacientes),
    rojo: rojas.length > 0,
    vacia: false,
  };
}

// ── Listos para programar ─────────────────────────────────────────────────────

/** «6 sin fecha · 2 con recomendaciones»; rojo si a alguno le vencen los labs en 3 días o menos. */
export function resumenListos(
  listos: readonly { recomendaciones: readonly unknown[]; avisoLabs: string | null }[],
  tusPacientes = 0,
): ResumenSeccion {
  if (listos.length === 0) return vacia("Nadie espera fecha");
  const porVencer = listos.filter((l) => l.avisoLabs).length;
  const conRec = listos.filter((l) => l.recomendaciones.length > 0).length;
  const rojas = porVencer ? [`${porVencer} con laboratorios por vencer`] : [];
  const grises = [`${listos.length} sin fecha`, conRec ? `${conRec} con recomendaciones` : null];
  return {
    cuenta: String(listos.length),
    partes: armar(
      rojas,
      grises.filter((x): x is string => Boolean(x)),
      tusPacientes,
    ),
    rojo: porVencer > 0,
    vacia: false,
  };
}

// ── Les falta algo ────────────────────────────────────────────────────────────

export interface RenglonLesFalta {
  /** Cuántas cosas le faltan para quedar listo (1 = «a un solo paso»). */
  pasos: number;
  /** Tiene una solicitud sin recabar hace más de 12 h (la pelota es nuestra). */
  atorada: boolean;
  /** Lo que lo detiene pasa del umbral de pendientes antiguos (naranja adentro). */
  enAlerta: boolean;
}

/**
 * Los renglones de «Les falta algo» (los mismos que pinta la lista) con lo que dice su título:
 * cuántas cosas le faltan, con la MISMA regla viva que reparte entre «Listos» y «Les falta»
 * (`estadoProgramar`; sin nada escrito, «lo que se pidió» cuenta como una), y si alguno de sus
 * pendientes es una solicitud sin recabar hace `horas` o más (`solicitudAtorada`).
 */
export function renglonesLesFalta(
  lesFalta: readonly { estanciaId: string; faltanteEnAlerta: boolean }[],
  filaDe: (estanciaId: string) => Pick<FilaCenso, "programar" | "pendientes"> | null | undefined,
  ahora: string,
  horas: number = HORAS_SOLICITUD_ATORADA,
): RenglonLesFalta[] {
  const instante = new Date(ahora);
  return lesFalta.map((r) => {
    const f = filaDe(r.estanciaId);
    return {
      pasos: f?.programar ? Math.max(1, estadoProgramar(f.programar).falta.length) : 1,
      atorada: Boolean(f?.pendientes.some((x) => solicitudAtorada(x, instante, horas))),
      enAlerta: r.faltanteEnAlerta,
    };
  });
}

/**
 * «3 a un solo paso · 2 pasan del límite»; rojo si alguno tiene una solicitud sin recabar hace más
 * de 12 h (mientras no exista «la pelota» de las valoraciones, entrega 6).
 */
export function resumenLesFalta(
  renglones: readonly RenglonLesFalta[],
  horasAtorada: number,
  tusPacientes = 0,
): ResumenSeccion {
  if (renglones.length === 0) return vacia("A nadie le falta nada");
  const atorados = renglones.filter((r) => r.atorada).length;
  const unPaso = renglones.filter((r) => r.pasos === 1).length;
  const enAlerta = renglones.filter((r) => r.enAlerta).length;
  const rojas = atorados ? [`${atorados} sin recabar hace más de ${horasAtorada} h`] : [];
  const grises = [
    unPaso ? `${unPaso} a un solo paso` : null,
    enAlerta ? `${plural(enAlerta, "pasa", "pasan")} del límite` : null,
  ].filter((x): x is string => Boolean(x));
  if (grises.length === 0) grises.push(plural(renglones.length, "aún no listo", "aún no listos"));
  return {
    cuenta: String(renglones.length),
    partes: armar(rojas, grises, tusPacientes),
    rojo: atorados > 0,
    vacia: false,
  };
}

// ── Preparar para mañana ──────────────────────────────────────────────────────

/** Hora de corte de la preparación mientras no haya horarios del hospital (§5.8, punto 4). */
export const HORA_CORTE_PREPARACION = "18:00";

/** ¿La lectura ya pasó la hora de corte del día, en la zona del servicio? */
export function pasoElCorte(
  ahora: string,
  zona?: string | null,
  corte: string = HORA_CORTE_PREPARACION,
): boolean {
  const pared = paredEnZona(new Date(ahora), zona);
  return pared.slice(11, 16) >= corte;
}

export interface CirugiaDeManana {
  /** Tareas que aplican y cuántas están hechas (con lo marcado en la pantalla). */
  aplican: number;
  hechas: number;
  ayunoIndicado: boolean;
}

/**
 * «5 se operan mañana · 1 sin ayuno indicado»; rojo si falta algo de la preparación y la lectura
 * ya pasó la hora de corte (18:00 de fábrica): entonces lo que falta va primero.
 */
export function resumenManana(
  cirugias: readonly CirugiaDeManana[],
  corteVencido: boolean,
): ResumenSeccion {
  if (cirugias.length === 0) return vacia("Nadie se opera mañana");
  const sinAyuno = cirugias.filter((c) => !c.ayunoIndicado).length;
  // Con ayuno pero con otra tarea sin hacer (indicaciones, anticoagulante, antibiótico).
  const otras = cirugias.filter((c) => c.ayunoIndicado && c.hechas < c.aplican).length;
  const faltas = [
    sinAyuno ? `${sinAyuno} sin ayuno indicado` : null,
    otras ? `${otras} con preparación incompleta` : null,
  ].filter((x): x is string => Boolean(x));
  const total = plural(cirugias.length, "se opera mañana", "se operan mañana");
  const rojo = corteVencido && faltas.length > 0;
  return {
    cuenta: String(cirugias.length),
    partes: rojo ? armar(faltas, [total]) : armar([], [total, ...faltas]),
    rojo,
    vacia: false,
  };
}

/** ¿Una cirugía de mañana va en rojo adentro? (falta algo y ya pasó el corte). */
export const mananaEnRojo = (c: CirugiaDeManana, corteVencido: boolean) =>
  corteVencido && c.hechas < c.aplican;

// ── Programados ───────────────────────────────────────────────────────────────

export interface DiaParaResumen {
  /** Días de calendario desde hoy (0 hoy, 1 mañana; negativo: la fecha ya pasó). */
  enDias: number;
  pacientes: readonly { labsVencidos?: boolean; conRecomendaciones?: boolean }[];
}

/** ¿Un programado perdió su protocolo? Solo cuenta hoy y mañana (§5.3). */
export const programadoEnRojo = (enDias: number, p: { labsVencidos?: boolean }) =>
  (enDias === 0 || enDias === 1) && Boolean(p.labsVencidos);

/** «3 hoy · 5 mañana · 2 con recomendaciones»; rojo si uno de hoy o mañana tiene labs vencidos. */
export function resumenProgramados(dias: readonly DiaParaResumen[]): ResumenSeccion {
  const todos = dias.flatMap((d) => d.pacientes.map((p) => ({ d: d.enDias, p })));
  if (todos.length === 0) return vacia("Sin programados");
  const cuantos = (f: (d: number) => boolean) => todos.filter((x) => f(x.d)).length;
  const vencidos = todos.filter((x) => programadoEnRojo(x.d, x.p)).length;
  const pasadas = cuantos((d) => d < 0);
  const hoy = cuantos((d) => d === 0);
  const manana = cuantos((d) => d === 1);
  const despues = cuantos((d) => d > 1);
  const conRec = todos.filter((x) => x.p.conRecomendaciones).length;
  const rojas = vencidos ? [`${vencidos} con laboratorios vencidos`] : [];
  const grises = [
    pasadas ? `${pasadas} con fecha pasada` : null,
    hoy ? `${hoy} hoy` : null,
    manana ? `${manana} mañana` : null,
    despues ? `${despues} más adelante` : null,
    conRec ? `${conRec} con recomendaciones` : null,
  ].filter((x): x is string => Boolean(x));
  return {
    cuenta: String(todos.length),
    partes: armar(rojas, grises),
    rojo: vencidos > 0,
    vacia: false,
  };
}

// ── Salidas ───────────────────────────────────────────────────────────────────

/** Días de alta detenida a partir de los cuales va en rojo («más de un día»). */
export const DIAS_ALTA_DETENIDA_ROJO = 1;

export const altaDetenidaEnRojo = (d: { dias_cama_perdidos: number | null }) =>
  Number(d.dias_cama_perdidos ?? 0) > DIAS_ALTA_DETENIDA_ROJO;

/** «2 por egresar hoy · 1 alta detenida · 3 prealtas»; rojo si un alta lleva detenida más de un día. */
export function resumenSalidas(s: {
  porEgresar: number;
  altasDetenidas: readonly { dias_cama_perdidos: number | null }[];
  prealtas: number;
}): ResumenSeccion {
  const total = s.porEgresar + s.altasDetenidas.length + s.prealtas;
  if (total === 0) return vacia("Sin salidas por ahora");
  const viejas = s.altasDetenidas.filter(altaDetenidaEnRojo);
  const rojas: string[] = [];
  if (viejas.length === 1) {
    const d = Math.floor(Number(viejas[0].dias_cama_perdidos));
    rojas.push(`1 alta detenida hace ${plural(d, "día", "días")}`);
  } else if (viejas.length > 1) {
    rojas.push(`${viejas.length} altas detenidas hace más de un día`);
  }
  const otrasDetenidas = s.altasDetenidas.length - viejas.length;
  const grises = [
    s.porEgresar ? `${s.porEgresar} por egresar hoy` : null,
    otrasDetenidas
      ? plural(
          otrasDetenidas,
          viejas.length ? "alta detenida más" : "alta detenida",
          viejas.length ? "altas detenidas más" : "altas detenidas",
        )
      : null,
    s.prealtas ? plural(s.prealtas, "prealta", "prealtas") : null,
  ].filter((x): x is string => Boolean(x));
  return {
    cuenta: String(total),
    partes: armar(rojas, grises),
    rojo: viejas.length > 0,
    vacia: false,
  };
}

// ── Pendientes del piso ───────────────────────────────────────────────────────

/** Tipos urgentes: si nadie los ha pedido, la sección va en rojo (§5.3). */
export const TIPOS_URGENTES = ["transfundir"] as const;

const NOMBRE_URGENTE: Record<(typeof TIPOS_URGENTES)[number], [string, string]> = {
  transfundir: ["transfusión", "transfusiones"],
};

export const esUrgenteSinPedir = (x: { tipo: string; tiempo: "pedir" | "recabar" | null }) =>
  (TIPOS_URGENTES as readonly string[]).includes(x.tipo) && x.tiempo === "pedir";

/**
 * «12 por pedir · 18 por recabar · 6 pasan de 72 h». Cuenta = la suma de los tipos que se ven.
 * Rojo SOLO si hay un pendiente de tipo urgente que nadie ha pedido: nunca por antigüedad (con 40
 * pacientes siempre hay alguno viejo y un rojo permanente deja de verse; la antigüedad va en gris).
 */
export function resumenPendientes(
  grupos: readonly {
    conteo: number;
    pacientes: readonly { tipo: string; tiempo: "pedir" | "recabar" | null }[];
  }[],
  antiguos: { enAlerta: number; umbralHoras: number } | null | undefined,
): ResumenSeccion {
  const total = grupos.reduce((s, g) => s + g.conteo, 0);
  if (total === 0) return vacia("Sin pendientes abiertos");
  const todos = grupos.flatMap((g) => g.pacientes);
  const rojas: string[] = [];
  for (const t of TIPOS_URGENTES) {
    const n = todos.filter((x) => x.tipo === t && esUrgenteSinPedir(x)).length;
    if (n) rojas.push(`${plural(n, NOMBRE_URGENTE[t][0], NOMBRE_URGENTE[t][1])} sin pedir`);
  }
  const pedir = todos.filter((x) => x.tiempo === "pedir").length;
  const recabar = todos.filter((x) => x.tiempo === "recabar").length;
  const grises = [
    pedir ? `${pedir} por pedir` : null,
    recabar ? `${recabar} por recabar` : null,
    pedir + recabar === 0 ? plural(total, "abierto", "abiertos") : null,
    antiguos?.enAlerta
      ? `${plural(antiguos.enAlerta, "pasa", "pasan")} de ${textoUmbral(antiguos.umbralHoras)}`
      : null,
  ].filter((x): x is string => Boolean(x));
  return {
    cuenta: String(total),
    partes: armar(rojas, grises),
    rojo: rojas.length > 0,
    vacia: false,
  };
}

// ── Cómo va la guardia ────────────────────────────────────────────────────────

/**
 * «3 ingresos · 2 de 5 cirugías realizadas»; la cuenta es la letra de la guardia. Rojo si la
 * entrega no se hizo y quien mira la puede ver (el jefe y esa guardia).
 */
export function resumenGuardia(g: {
  letra: string | null;
  ingresos: number;
  cirugias: { programadas: number; realizadas: number; porOperar: number };
  noSeEntrego: { guardia: string } | null;
}): ResumenSeccion {
  const rojas = g.noSeEntrego ? [`no se entregó la guardia ${g.noSeEntrego.guardia}`] : [];
  const grises = [
    g.ingresos ? plural(g.ingresos, "ingreso", "ingresos") : "sin ingresos",
    g.cirugias.programadas
      ? `${g.cirugias.realizadas} de ${plural(g.cirugias.programadas, "cirugía realizada", "cirugías realizadas")}`
      : "sin cirugías hoy",
    g.cirugias.porOperar ? `${g.cirugias.porOperar} por operar` : null,
  ].filter((x): x is string => Boolean(x));
  return {
    cuenta: g.letra,
    partes: armar(rojas, grises),
    rojo: rojas.length > 0,
    vacia: false,
  };
}
