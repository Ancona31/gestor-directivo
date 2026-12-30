/**
 * "Siguiente paso" de cada paciente: UNA sola acción principal (fricción mínima: el botón grande
 * de la ficha). Mismo orden que `nextStep` de la maqueta aprobada (docs/maquetas/embudos-salida.html):
 *
 * 1. Operado sin salida marcada (cirugía realizada; aún no alta/prealta/en evolución) → marcar
 *    salida (§12).
 * 2. Listo para alta (incluida la prealta cumplida y la alta demorada AUTOMÁTICA, que se guarda
 *    como listo para alta) → egresar. La alta demorada GUARDADA (con su causa: sin ambulancia,
 *    familiar no llega…) no: está en espera (7) y la tarea es lo que la detiene (p20, 1126).
 * 3. A cargo de otro servicio sin la actualización de hoy → actualizar hoy (§7, a diario).
 * 4. En evolución sin la actualización de hoy → actualizar hoy.
 * 5. Prequirúrgico (recién ingresado o listo para programar):
 *    - recién ingresado en rojo → resolver lo que impide operar;
 *    - le falta protocolo (pendientes de protocolo o semáforo incompleto) → completar protocolo;
 *    - con el pendiente "Programar cirugía" (0152, 0451): le falta algo → «Completar protocolo»
 *      con lo que falta; listo → «Listo para programar» (sin pregunta: espera la fecha);
 *    - listo para programar en verde (aún sin el pendiente) → programar.
 * 6. Con pendientes abiertos → resolverlos ("Resolver: X" o "Resolver pendientes · n").
 * 7. Nada que tocar: se informa (cirugía programada, prealta corriendo, alta demorada en espera
 *    con su causa, quién y cuándo, o "Al corriente").
 *
 * Paciente GRAVE: nunca se le ofrece egresar, marcar salida ni programar como paso principal.
 * Solo actualizar hoy (3–4) o resolver sus pendientes (6); si no hay nada, "Al corriente".
 */
import { motivoManejoConjunto } from "./conjunto";
import { textoPendiente } from "./etiquetas";
import { textoCirugiaProgramada } from "./cirugia-programada";
import { estadoProgramar, protocoloDelListo, recomendacionesDeFila } from "./recomendaciones";
import { estadoEfectivo } from "./reglas";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { esPendienteDeDiagnostico } from "./diagnostico";
import { quienYCuandoDemora, textoEnEspera } from "./demora";
import { esValoracionQueFalta } from "./motivos-protocolo";
import type { FilaCenso } from "./fila";
import type { OrigenPendiente, TipoPendiente } from "./tipos";

export type AccionPrincipal =
  /** Solo en el botón de la tarjeta (`pasoDeLaTarjeta`, por-completar.ts); nunca de `siguientePaso`. */
  | "completar_ingreso"
  | "actualizar_hoy"
  | "marcar_salida"
  | "resolver_impedimento"
  | "completar_protocolo"
  | "programar"
  | "esperar_cirugia"
  | "esperar_prealta"
  | "esperar_salida"
  | "egresar"
  | "resolver_pendientes"
  | "al_corriente";

export interface SiguientePaso {
  accion: AccionPrincipal;
  texto: string;
  /** Detalle breve: lo que falta, horas restantes, causa de la demora… */
  detalle: string | null;
  /** false = no hay nada que tocar ahora (solo se informa). */
  accionable: boolean;
}

/** Pendientes que forman el protocolo prequirúrgico. */
export const PENDIENTES_PROTOCOLO: readonly TipoPendiente[] = [
  "labs_prequirurgicos",
  "labs_tomados",
  "ecg",
  "rx_lesion",
  "rx_torax",
  "vpo",
  "vpa",
  "tomar_tsh",
];

/**
 * ¿Es pieza del protocolo de este paciente? En un operado la radiografía de la lesión ya no lo es
 * (Ángel, 25 dic): es la imagen «Lesión, antes» de su resultado (`imagenesDelOperado`).
 */
export const esPiezaDelProtocolo = (tipo: TipoPendiente, operado: boolean | undefined): boolean =>
  PENDIENTES_PROTOCOLO.includes(tipo) && !(operado && tipo === "rx_lesion");

/**
 * ¿Tiene el protocolo prequirúrgico pendiente? Igual que app.protocolo_pendiente (0421): sin
 * cirugía realizada y con algún pendiente del protocolo abierto. Con él, irse pide antes por qué
 * se va sin operarse (candado de alta).
 */
export function protocoloPendiente(f: {
  cirugia?: { estado: string } | null;
  operado?: boolean;
  pendientes: readonly { tipo: TipoPendiente }[];
}): boolean {
  return (
    f.cirugia?.estado !== "realizada" &&
    f.pendientes.some((p) => esPiezaDelProtocolo(p.tipo, f.operado))
  );
}

const CON_OPERACION_PROPIA: readonly TipoPendiente[] = [
  "a_cargo_otro_servicio",
  "envio_tercer_nivel",
  "programar_cirugia",
];

/**
 * Pendientes que no se palomean con un toque: se resuelven en su embudo (0150–0152). Tocar el
 * renglón (ficha, Hoy en el piso) lleva ahí. El otro servicio y el traslado se cumplen con su
 * trámite (p2, 0971): la actualización de hoy («Regresa a Ortopedia» incluido) y el traslado
 * (egresar por traslado o cancelar el envío).
 */
export const EMBUDO_DE_PENDIENTE: Partial<
  Record<TipoPendiente, { embudo: string; etiqueta: string }>
> = {
  programar_cirugia: { embudo: "programar", etiqueta: "Abrir" },
  preguntar_cirugia: { embudo: "requiere-cirugia", etiqueta: "Responder" },
  anotar_cama: { embudo: "cama", etiqueta: "Anotar" },
  a_cargo_otro_servicio: { embudo: "actualizar", etiqueta: "Actualizar" },
  envio_tercer_nivel: { embudo: "tercer-nivel", etiqueta: "Abrir" },
};

/**
 * ¿Ofrecer «No aplica» en este pendiente? Lo que la base dice (`puede_no_aplica`, 0640), salvo
 * «Cerrar la cirugía»: solo sale de Quirófano, cerrándola, suspendiéndola o cancelándola (p2, 0971).
 */
export function ofreceNoAplica(p: {
  tipo: TipoPendiente;
  origen?: OrigenPendiente;
  datos?: unknown;
  puede_no_aplica?: boolean;
}): boolean {
  return Boolean(p.puede_no_aplica) && !cirugiaPorCerrar(p);
}

/**
 * «Cerrar la cirugía del …» (Quirófano, 0941/0953: tipo «otro» nacido por regla con
 * `datos.cirugia_id`): la cirugía de la que falta el cierre, o null si el pendiente es otro. Piso no
 * lo palomea: lleva al cierre y Quirófano lo cumple al registrarlo (p1, decisión de Ángel; 0970).
 */
export function cirugiaPorCerrar(p: {
  tipo: TipoPendiente;
  origen?: OrigenPendiente;
  datos?: unknown;
}): string | null {
  if (p.tipo !== "otro" || p.origen === "manual" || p.origen === "cadena") return null;
  const id = (p.datos as { cirugia_id?: unknown } | null | undefined)?.cirugia_id;
  return typeof id === "string" && id ? id : null;
}

/**
 * Adónde lleva tocar un pendiente que se cumple en su pantalla (su embudo o el cierre de la
 * cirugía), con el verbo del botón. null: se resuelve en el piso (hoja, pregunta o palomita).
 */
export function destinoDePendiente(
  p: { tipo: TipoPendiente; origen?: OrigenPendiente; datos?: unknown },
  estanciaId: string,
): { href: string; etiqueta: string } | null {
  const cirugia = cirugiaPorCerrar(p);
  if (cirugia) return { href: `${RUTA_CIERRE}/${cirugia}`, etiqueta: "Abrir" };
  const embudo = EMBUDO_DE_PENDIENTE[p.tipo];
  return embudo
    ? { href: `/censo/${estanciaId}/${embudo.embudo}`, etiqueta: embudo.etiqueta }
    : null;
}

/**
 * ¿Se puede dar por hecho con un toque? Lo que tiene su pantalla se cumple haciéndolo ahí: el
 * cierre de la cirugía, los embudos, las preguntas del ingreso y el diagnóstico (espejo de
 * app.pendiente_se_cierra_haciendo, 0970). Lo escrito a mano y lo demás, sí.
 */
export function sePalomea(p: { tipo: TipoPendiente; origen?: OrigenPendiente; datos?: unknown }) {
  return (
    !cirugiaPorCerrar(p) &&
    !EMBUDO_DE_PENDIENTE[p.tipo] &&
    !PREGUNTA_DE_PENDIENTE[p.tipo] &&
    !esPendienteDeDiagnostico(p.tipo)
  );
}

/** Preguntas del ingreso que se pueden dejar para después y contestar luego (0310). */
export const PREGUNTAS_ANTECEDENTE = ["alergias", "cronicas", "anticoagulante"] as const;
export type PreguntaAntecedente = (typeof PREGUNTAS_ANTECEDENTE)[number];

/**
 * Pendientes que son una pregunta: no se palomean, se contestan (defecto D1 de la mesa de Piso).
 * Tocarlos abre la misma hoja de opciones del ingreso y el pendiente se cierra con la respuesta.
 */
export const PREGUNTA_DE_PENDIENTE: Partial<Record<TipoPendiente, PreguntaAntecedente>> = {
  preguntar_alergias: "alergias",
  preguntar_cronicas: "cronicas",
  preguntar_anticoagulante: "anticoagulante",
};

type Entrada = Pick<
  FilaCenso,
  | "estado"
  | "prealta_hasta"
  | "estado_motivo"
  | "semaforo"
  | "cirugia"
  | "manejo_conjunto"
  | "grave"
  | "pendientes"
> &
  Partial<
    Pick<
      FilaCenso,
      "actualizacion" | "programar" | "valoraciones" | "demora" | "operado" | "protocolo"
    >
  >;

export function siguientePaso(f: Entrada, ahora: Date): SiguientePaso {
  const estado = estadoEfectivo(f.estado, f.prealta_hasta, ahora);
  const grave = f.grave;

  // 1. Operado sin salida.
  const operadoSinSalida =
    f.cirugia?.estado === "realizada" &&
    f.cirugia.salida === null &&
    estado !== "listo_para_alta" &&
    estado !== "alta_demorada" &&
    estado !== "prealta";
  if (!grave && operadoSinSalida) {
    return {
      accion: "marcar_salida",
      texto: "Marcar salida del operado",
      detalle:
        f.cirugia?.sangrado_ml !== null && f.cirugia?.sangrado_ml !== undefined
          ? `Operado · sangró ${f.cirugia.sangrado_ml} ml`
          : "Alta, prealta o en evolución",
      accionable: true,
    };
  }

  // 2. Puede irse. La alta demorada guardada espera lo que la detiene (7).
  if (!grave && estado === "listo_para_alta") {
    return { accion: "egresar", texto: "Egresar", detalle: "Listo para alta", accionable: true };
  }

  // 3–4. Actualización diaria.
  if (f.manejo_conjunto && !f.actualizacion?.hoy) {
    const motivo = motivoManejoConjunto(f.manejo_conjunto);
    return {
      accion: "actualizar_hoy",
      texto: "Actualizar hoy",
      detalle: `Con ${f.manejo_conjunto.servicio}${motivo ? `: ${motivo}` : ""}`,
      accionable: true,
    };
  }
  if (estado === "en_evolucion" && !f.actualizacion?.hoy) {
    return {
      accion: "actualizar_hoy",
      texto: "Actualizar hoy",
      detalle: `En evolución · ${f.estado_motivo ?? "sin motivo"}`,
      accionable: true,
    };
  }

  // 5. Prequirúrgico.
  if (!grave && (estado === "recien_ingresado" || estado === "listo_para_programar")) {
    const primero = f.semaforo.motivos[0] ?? null;
    if (estado === "recien_ingresado" && f.semaforo.color === "rojo") {
      return {
        accion: "resolver_impedimento",
        texto: "Resolver lo que impide operar",
        detalle: primero?.texto ?? null,
        accionable: true,
      };
    }
    const protocolo = f.pendientes.filter(
      (p) => esPiezaDelProtocolo(p.tipo, f.operado) || esValoracionQueFalta(f, p.id),
    );
    if (protocolo.length > 0 || estado === "recien_ingresado") {
      return {
        accion: "completar_protocolo",
        texto:
          protocolo.length > 0
            ? `Completar protocolo · ${protocolo.length === 1 ? "falta 1" : `faltan ${protocolo.length}`}`
            : "Completar protocolo",
        detalle:
          protocolo.length > 0
            ? protocolo.map(textoPendiente).join(", ")
            : (primero?.texto ?? null),
        accionable: true,
      };
    }
    if (f.programar) {
      const { condicion, falta } = estadoProgramar(f.programar);
      if (condicion === "le_falta")
        return {
          accion: "programar",
          texto: "Completar protocolo",
          detalle: falta.length ? `Falta: ${falta.join(", ")}` : "Falta resolver lo que se pidió",
          accionable: true,
        };
      return {
        accion: "programar",
        texto: "Listo para programar",
        detalle: recomendacionesDeFila(f).length
          ? "Con recomendaciones · espera la fecha"
          : `${protocoloDelListo(f)} · espera la fecha`,
        accionable: true,
      };
    }
    if (f.semaforo.color === "verde") {
      return { accion: "programar", texto: "Programar cirugía", detalle: null, accionable: true };
    }
  }

  // 6. Pendientes (los que se resuelven con un toque; otro servicio y traslado tienen su
  // propia operación y no cuentan aquí).
  const porResolver = f.pendientes.filter((p) => !CON_OPERACION_PROPIA.includes(p.tipo));
  if (porResolver.length > 0) {
    const n = porResolver.length;
    return {
      accion: "resolver_pendientes",
      texto: n === 1 ? `Resolver: ${textoPendiente(porResolver[0])}` : `Resolver pendientes · ${n}`,
      detalle: n === 1 ? "Un toque para resolverlo" : porResolver.map(textoPendiente).join(", "),
      accionable: true,
    };
  }

  // 7. Nada que tocar.
  if (estado === "programado") {
    return {
      accion: "esperar_cirugia",
      // Con su fecha (Ángel, 3 dic): «Cirugía programada · jueves 3 de diciembre».
      texto: textoCirugiaProgramada(f.cirugia?.fecha_programada, ahora),
      detalle: null,
      accionable: false,
    };
  }
  if (estado === "alta_demorada") {
    // «En espera: sin ambulancia · la marcó R2 Fulano a las 10:40» (p20): no se le propone egresar;
    // «Ya se fue» está donde se ve la detenida (ficha, Resumen de piso).
    return {
      accion: "esperar_salida",
      texto: textoEnEspera(f.demora?.motivo ?? f.estado_motivo),
      detalle: f.demora ? quienYCuandoDemora(f.demora, ahora) : null,
      accionable: false,
    };
  }
  if (estado === "prealta") {
    const restante = f.prealta_hasta
      ? Math.max(0, Math.ceil((Date.parse(f.prealta_hasta) - ahora.getTime()) / 3_600_000))
      : null;
    return {
      accion: "esperar_prealta",
      texto: "En prealta",
      detalle: restante !== null ? `Listo para alta en ${restante} h` : null,
      accionable: false,
    };
  }
  return {
    accion: "al_corriente",
    texto: "Al corriente",
    detalle: estado === "en_evolucion" ? "Actualizado hoy" : null,
    accionable: false,
  };
}
