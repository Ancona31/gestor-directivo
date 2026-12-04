/**
 * La línea de resumen de «Les falta algo» (S1), aislada para que quien cambie el CONTENIDO de la
 * sección (agrupado por quién tiene la pelota, v3) la ajuste aquí sin tocar las demás. Regla: la
 * cuenta y la línea salen de los MISMOS renglones que pinta la lista; las pruebas de
 * `secciones.test.ts` («Les falta algo») comparan una con otra.
 */
import { HORAS_SOLICITUD_ATORADA, solicitudAtorada } from "../censo/ciclo";
import type { FilaCenso } from "../censo/fila";
import { estadoProgramar } from "../censo/recomendaciones";
import type { PelotaHilo } from "../censo/hilo";
import { armar, plural, vacia, type ResumenSeccion } from "./linea";

// ── Les falta algo ────────────────────────────────────────────────────────────

export interface RenglonLesFalta {
  /** Cuántas cosas le faltan para quedar listo (1 = «a un solo paso»). */
  pasos: number;
  /** Tiene una solicitud sin recabar hace más de 12 h (la pelota es nuestra). */
  atorada: boolean;
  /** Lo que lo detiene pasa del umbral de pendientes antiguos (naranja adentro). */
  enAlerta: boolean;
  /** Quién tiene la pelota (entrega 6, `pelotaDelPaciente`); la lista se agrupa por ella. */
  pelota?: PelotaHilo;
}

/**
 * Los renglones de «Les falta algo» (los mismos que pinta la lista) con lo que dice su título:
 * cuántas cosas le faltan, con la MISMA regla viva que reparte entre «Listos» y «Les falta»
 * (`estadoProgramar`; sin nada escrito, «lo que se pidió» cuenta como una), y si alguno de sus
 * pendientes es una solicitud sin recabar hace `horas` o más (`solicitudAtorada`).
 */
export function renglonesLesFalta(
  lesFalta: readonly { estanciaId: string; faltanteEnAlerta: boolean; pelota?: PelotaHilo }[],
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
      ...(r.pelota ? { pelota: r.pelota } : {}),
    };
  });
}

/**
 * «1 espera decisión de jefatura · 3 a un solo paso · 2 pasan del límite»; rojo si alguno tiene una
 * solicitud sin recabar hace más de 12 h. Con la pelota (entrega 6), lo que espera al jefe va primero:
 * es lo único que nadie más del piso puede destrabar.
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
  const jefatura = renglones.filter((r) => r.pelota === "jefatura").length;
  const grises = [
    jefatura ? `${jefatura} ${jefatura === 1 ? "espera" : "esperan"} decisión de jefatura` : null,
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
