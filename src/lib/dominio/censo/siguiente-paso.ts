/**
 * "Siguiente paso" de cada paciente: UNA sola acción principal (fricción mínima: el botón grande
 * de la ficha). Mismo orden que `nextStep` de la maqueta aprobada (docs/maquetas/embudos-salida.html):
 *
 * 1. Operado sin salida marcada (cirugía realizada; aún no alta/prealta/en evolución) → marcar
 *    salida (§12).
 * 2. Listo para alta (incluida la prealta cumplida) o alta demorada → egresar.
 * 3. A cargo de otro servicio sin la actualización de hoy → actualizar hoy (§7, a diario).
 * 4. En evolución sin la actualización de hoy → actualizar hoy.
 * 5. Prequirúrgico (recién ingresado o listo para programar):
 *    - recién ingresado en rojo → resolver lo que impide operar;
 *    - le falta protocolo (pendientes de protocolo o semáforo incompleto) → completar protocolo;
 *    - con el pendiente "Programar cirugía" (0152): condicionado → lo que falta; listo sin
 *      confirmar → "Programar cirugía" (pregunta si está completo y apto); confirmado → "Listo
 *      para programar" (espera la fecha del jefe);
 *    - listo para programar en verde (aún sin el pendiente) → programar.
 * 6. Con pendientes abiertos → resolverlos ("Resolver: X" o "Resolver pendientes · n").
 * 7. Nada que tocar: se informa (cirugía programada, prealta corriendo o "Al corriente").
 *
 * Paciente GRAVE: nunca se le ofrece egresar, marcar salida ni programar como paso principal.
 * Solo actualizar hoy (3–4) o resolver sus pendientes (6); si no hay nada, "Al corriente".
 */
import { textoPendiente } from "./etiquetas";
import { textoCirugiaProgramada } from "./cirugia-programada";
import { estadoEfectivo } from "./reglas";
import type { FilaCenso } from "./fila";
import type { TipoPendiente } from "./tipos";

export type AccionPrincipal =
  | "actualizar_hoy"
  | "marcar_salida"
  | "resolver_impedimento"
  | "completar_protocolo"
  | "programar"
  | "esperar_cirugia"
  | "esperar_prealta"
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
 * ¿Tiene el protocolo prequirúrgico pendiente? Igual que app.protocolo_pendiente (0421): sin
 * cirugía realizada y con algún pendiente del protocolo abierto. Con él, irse pide antes por qué
 * se va sin operarse (candado de alta).
 */
export function protocoloPendiente(f: {
  cirugia?: { estado: string } | null;
  pendientes: readonly { tipo: TipoPendiente }[];
}): boolean {
  return (
    f.cirugia?.estado !== "realizada" &&
    f.pendientes.some((p) => PENDIENTES_PROTOCOLO.includes(p.tipo))
  );
}

const CON_OPERACION_PROPIA: readonly TipoPendiente[] = [
  "a_cargo_otro_servicio",
  "envio_tercer_nivel",
  "programar_cirugia",
];

/**
 * Pendientes que no se palomean con un toque: se resuelven en su embudo (0150–0152). Tocar el
 * renglón (ficha, Hoy en el piso) lleva ahí.
 */
export const EMBUDO_DE_PENDIENTE: Partial<
  Record<TipoPendiente, { embudo: string; etiqueta: string }>
> = {
  programar_cirugia: { embudo: "programar", etiqueta: "Abrir" },
  preguntar_cirugia: { embudo: "requiere-cirugia", etiqueta: "Responder" },
  anotar_cama: { embudo: "cama", etiqueta: "Anotar" },
};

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
  | "a_cargo_otro_servicio"
  | "grave"
  | "pendientes"
> &
  Partial<Pick<FilaCenso, "actualizacion" | "programar">>;

/** Condición que se ve de "Programar": la guardada, o condicionado si al leer ya no cumple. */
export function condicionProgramar(p: NonNullable<FilaCenso["programar"]>): {
  condicion: "listo" | "condicionado";
  falta: string[];
} {
  const falta = [
    ...p.faltantes.map(
      (x) =>
        x.descripcion?.replace(/^Para programar: /, "").replace(/ \(pidió [^)]*\)$/, "") ??
        "lo que se pidió",
    ),
    ...(p.ahora?.motivos ?? p.motivos),
  ];
  const condicionado = p.condicion === "condicionado" || (p.ahora ? !p.ahora.cumple : false);
  return { condicion: condicionado ? "condicionado" : "listo", falta };
}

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

  // 2. Puede irse.
  if (!grave && (estado === "listo_para_alta" || estado === "alta_demorada")) {
    return {
      accion: "egresar",
      texto: "Egresar",
      detalle: estado === "alta_demorada" ? f.estado_motivo : "Listo para alta",
      accionable: true,
    };
  }

  // 3–4. Actualización diaria.
  if (f.a_cargo_otro_servicio && !f.a_cargo_otro_servicio.actualizado_hoy) {
    return {
      accion: "actualizar_hoy",
      texto: "Actualizar hoy",
      detalle: f.a_cargo_otro_servicio.servicio
        ? `Con ${f.a_cargo_otro_servicio.servicio}: ${f.a_cargo_otro_servicio.motivo}`
        : "A cargo de otro servicio",
      accionable: true,
    };
  }
  if (estado === "en_evolucion" && !f.a_cargo_otro_servicio && !f.actualizacion?.hoy) {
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
    const protocolo = f.pendientes.filter((p) => PENDIENTES_PROTOCOLO.includes(p.tipo));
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
      const { condicion, falta } = condicionProgramar(f.programar);
      if (condicion === "condicionado")
        return {
          accion: "programar",
          texto: "Programar: condicionado",
          detalle: falta.length ? `Falta: ${falta.join(", ")}` : "Falta resolver lo que se pidió",
          accionable: true,
        };
      if (f.programar.confirmado_en)
        return {
          accion: "programar",
          texto: "Listo para programar",
          detalle: "Completo y apto · espera la fecha del jefe",
          accionable: true,
        };
      return {
        accion: "programar",
        texto: "Programar cirugía",
        detalle: "¿El protocolo está completo y es apto?",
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
