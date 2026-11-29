/**
 * "Siguiente paso" de cada paciente: UNA sola acción principal según su estado (fricción
 * mínima: el botón grande de la tarjeta o de la fila). Orden de prioridad:
 *
 * 1. A cargo de otro servicio sin la actualización de hoy → anotarla (§7, exigida a diario).
 * 2. Operado sin salida marcada (cirugía realizada, aún no alta/prealta/en evolución) → marcar
 *    salida (§12).
 * 3. Por estado:
 *    - recién ingresado: si algo impide operar → resolverlo; si no → completar protocolo (lo
 *      primero que falte);
 *    - listo para programar → programar;
 *    - programado → esperar la cirugía (sin acción en el censo);
 *    - en evolución → valorar si ya puede irse (marcar listo para alta);
 *    - prealta → esperar las 24 h (cumplidas: egresar);
 *    - listo para alta y alta demorada → egresar.
 */
import { estadoEfectivo } from "./reglas";
import type { FilaCenso } from "./fila";

export type AccionPrincipal =
  | "actualizar_hoy"
  | "marcar_salida"
  | "resolver_impedimento"
  | "completar_protocolo"
  | "programar"
  | "esperar_cirugia"
  | "valorar_alta"
  | "esperar_prealta"
  | "egresar";

export interface SiguientePaso {
  accion: AccionPrincipal;
  texto: string;
  /** Detalle breve: lo que falta, horas restantes, causa de la demora… */
  detalle: string | null;
  /** false = no hay nada que tocar ahora (solo se informa). */
  accionable: boolean;
}

type Entrada = Pick<
  FilaCenso,
  "estado" | "prealta_hasta" | "estado_motivo" | "semaforo" | "cirugia" | "a_cargo_otro_servicio"
>;

export function siguientePaso(f: Entrada, ahora: Date): SiguientePaso {
  if (f.a_cargo_otro_servicio && !f.a_cargo_otro_servicio.actualizado_hoy) {
    return {
      accion: "actualizar_hoy",
      texto: "Anotar en qué va hoy",
      detalle: f.a_cargo_otro_servicio.servicio
        ? `A cargo de ${f.a_cargo_otro_servicio.servicio}`
        : "A cargo de otro servicio",
      accionable: true,
    };
  }
  const estado = estadoEfectivo(f.estado, f.prealta_hasta, ahora);
  const operadoSinSalida =
    f.cirugia?.estado === "realizada" &&
    f.cirugia.salida === null &&
    estado !== "listo_para_alta" &&
    estado !== "alta_demorada" &&
    estado !== "prealta";
  if (operadoSinSalida) {
    return {
      accion: "marcar_salida",
      texto: "Marcar salida del operado",
      detalle: "Alta, prealta o en evolución",
      accionable: true,
    };
  }
  switch (estado) {
    case "recien_ingresado": {
      const primero = f.semaforo.motivos[0] ?? null;
      if (f.semaforo.color === "rojo") {
        return {
          accion: "resolver_impedimento",
          texto: "Resolver lo que impide operar",
          detalle: primero?.texto ?? null,
          accionable: true,
        };
      }
      return {
        accion: "completar_protocolo",
        texto: "Completar protocolo",
        detalle: primero?.texto ?? null,
        accionable: true,
      };
    }
    case "listo_para_programar":
      return { accion: "programar", texto: "Programar", detalle: null, accionable: true };
    case "programado":
      return {
        accion: "esperar_cirugia",
        texto: "Cirugía programada",
        detalle: null,
        accionable: false,
      };
    case "en_evolucion":
      return {
        accion: "valorar_alta",
        texto: "Marcar listo para alta",
        detalle: f.estado_motivo,
        accionable: true,
      };
    case "prealta": {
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
    case "listo_para_alta":
      return { accion: "egresar", texto: "Egresar", detalle: null, accionable: true };
    case "alta_demorada":
      return { accion: "egresar", texto: "Egresar", detalle: f.estado_motivo, accionable: true };
  }
}
