/**
 * Vigencias del protocolo de la consulta externa (quirofano-servicio.md §4; Ángel, 9 y 10-dic):
 * laboratorios, valoración preoperatoria (apto) y valoración preanestésica (apto), cada uno con su
 * fecha. De fábrica: preoperatoria 6 meses, preanestésica 3 y laboratorios 3; las configura el jefe
 * (`configuracion_servicio.quirofano`). Las de Piso (laboratorios 30 días) no son estas.
 *
 * Regla del borde: un estudio vale HASTA el día anterior a su vencimiento; el día de `venceEl` ya
 * está vencido (la maqueta: «venció el 6 de diciembre»).
 */

import { diasEntre, fechaDiaMes, sumarMeses } from "./dia";

export type PuntoProtocolo = "laboratorios" | "vpo" | "vpa";

export const PUNTOS_PROTOCOLO: readonly PuntoProtocolo[] = ["laboratorios", "vpo", "vpa"];

export const NOMBRE_PUNTO: Record<PuntoProtocolo, string> = {
  laboratorios: "Laboratorios",
  vpo: "Valoración preoperatoria",
  vpa: "Valoración preanestésica",
};

/** «laboratorios y valoración preanestésica»: para decirlos dentro de una frase. */
export function nombresDePuntos(puntos: readonly PuntoProtocolo[]): string {
  const n = puntos.map((p) => NOMBRE_PUNTO[p].toLowerCase());
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} y ${n.at(-1)}` : (n[0] ?? "");
}

/** Nombre corto para la cola: «Vence VPA en 12 días». */
export const NOMBRE_CORTO_PUNTO: Record<PuntoProtocolo, string> = {
  laboratorios: "laboratorios",
  vpo: "VPO",
  vpa: "VPA",
};

/** Fechas de cada punto del protocolo («AAAA-MM-DD»). */
export type ProtocoloExterna = Record<PuntoProtocolo, string>;

/** Meses de vigencia de cada punto. */
export type VigenciasMeses = Record<PuntoProtocolo, number>;

export const VIGENCIAS_DE_FABRICA: VigenciasMeses = { vpo: 6, vpa: 3, laboratorios: 3 };

/** Días antes del vencimiento en que la cola ya avisa (naranja). */
export const AVISO_VENCE_DIAS = 30;

export function venceEl(fecha: string, meses: number): string {
  return sumarMeses(fecha, meses);
}

export type EstadoVigencia = "vigente" | "por_vencer" | "vencida";

export interface VigenciaPunto {
  punto: PuntoProtocolo;
  fecha: string;
  vence: string;
  /** Días de hoy al vencimiento (0 o negativo: vencida). */
  dias: number;
  estado: EstadoVigencia;
}

export function vigenciaPunto(
  punto: PuntoProtocolo,
  fecha: string,
  hoy: string,
  vigencias: VigenciasMeses = VIGENCIAS_DE_FABRICA,
): VigenciaPunto {
  const vence = venceEl(fecha, vigencias[punto]);
  const dias = diasEntre(hoy, vence);
  return {
    punto,
    fecha,
    vence,
    dias,
    estado: dias <= 0 ? "vencida" : dias <= AVISO_VENCE_DIAS ? "por_vencer" : "vigente",
  };
}

/** Las tres vigencias, en el orden del protocolo. */
export function vigenciasProtocolo(
  p: ProtocoloExterna,
  hoy: string,
  vigencias: VigenciasMeses = VIGENCIAS_DE_FABRICA,
): VigenciaPunto[] {
  return PUNTOS_PROTOCOLO.map((k) => vigenciaPunto(k, p[k], hoy, vigencias));
}

/** El punto que vence primero (desempata el orden del protocolo). */
export function proximaAVencer(
  p: ProtocoloExterna,
  hoy: string,
  vigencias: VigenciasMeses = VIGENCIAS_DE_FABRICA,
): VigenciaPunto {
  return vigenciasProtocolo(p, hoy, vigencias).reduce((a, b) => (b.vence < a.vence ? b : a));
}

/** «Vence VPA en 12 días (22 de diciembre)» · «Venció VPO el 3 de diciembre». */
export function textoVigencia(v: VigenciaPunto): string {
  const n = NOMBRE_CORTO_PUNTO[v.punto];
  return v.dias <= 0
    ? `Venció ${n} el ${fechaDiaMes(v.vence)}`
    : `Vence ${n} en ${v.dias} día${v.dias === 1 ? "" : "s"} (${fechaDiaMes(v.vence)})`;
}

/** ¿Se puede enviar la solicitud? Todo presente y vigente hoy; lo que falta, en llano. */
export function faltasProtocolo(
  p: Partial<ProtocoloExterna>,
  hoy: string,
  vigencias: VigenciasMeses = VIGENCIAS_DE_FABRICA,
): string[] {
  const out: string[] = [];
  for (const k of PUNTOS_PROTOCOLO) {
    const f = p[k];
    if (!f) out.push(`Falta la fecha de ${NOMBRE_PUNTO[k].toLowerCase()}.`);
    else if (f > hoy) out.push(`La fecha de ${NOMBRE_PUNTO[k].toLowerCase()} es futura.`);
    else {
      const v = vigenciaPunto(k, f, hoy, vigencias);
      if (v.estado === "vencida") out.push(`${NOMBRE_PUNTO[k]} venció el ${fechaDiaMes(v.vence)}.`);
    }
  }
  return out;
}

/**
 * Avisos que no impiden al programar: lo que vence ANTES o el mismo día de la cirugía
 * («Los laboratorios vencen el 3 de enero, antes de la cirugía»).
 */
export function vencenAntesDeLaCirugia(
  p: ProtocoloExterna,
  fechaCirugia: string,
  vigencias: VigenciasMeses = VIGENCIAS_DE_FABRICA,
): string[] {
  const sujeto: Record<PuntoProtocolo, string> = {
    laboratorios: "Los laboratorios vencen",
    vpo: "La valoración preoperatoria vence",
    vpa: "La valoración preanestésica vence",
  };
  return PUNTOS_PROTOCOLO.flatMap((k) => {
    const v = venceEl(p[k], vigencias[k]);
    return v <= fechaCirugia ? [`${sujeto[k]} el ${fechaDiaMes(v)}, antes de la cirugía.`] : [];
  });
}
