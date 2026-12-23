/**
 * «Mis solicitudes» en el teléfono (maqueta de celular, 23-dic): separa lo que necesita algo del
 * médico de lo que ya tiene fecha y de lo que solo espera. Lógica sin pantalla.
 *
 * Necesita algo del médico: una suspendida que dice qué falta, o un punto del protocolo vencido (o
 * que vence antes de su cirugía). Las cerradas (operada, cancelada, retirada) van al final.
 */
import { fechaDiaMes } from "./dia";
import { estadoVisible, type EstadoSolicitud, type RetiroSolicitud } from "./solicitud-externa";
import {
  PUNTOS_PROTOCOLO,
  venceEl,
  type ProtocoloExterna,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "./vigencias";

export interface SolicitudParaAgrupar {
  estado: EstadoSolicitud;
  programada: { fecha: string } | null;
  retiro: RetiroSolicitud | null;
  suspension: { queFalta: string | null } | null;
  /** Fechas declaradas; null si no se pudieron leer (no se inventa que algo venció). */
  protocolo: ProtocoloExterna | null;
}

const VENCIDO: Record<PuntoProtocolo, string> = {
  laboratorios: "Laboratorios vencidos",
  vpo: "Valoración preoperatoria vencida",
  vpa: "Valoración preanestésica vencida",
};
const VENCE_ANTES: Record<PuntoProtocolo, string> = {
  laboratorios: "Los laboratorios vencen antes de la cirugía",
  vpo: "La valoración preoperatoria vence antes de la cirugía",
  vpa: "La valoración preanestésica vence antes de la cirugía",
};

/** Un estudio que ya no vale (o no valdrá el día de la cirugía), con su aviso. */
export interface EstudioPorRenovar {
  punto: PuntoProtocolo;
  texto: string;
}

/** Los estudios que el médico tiene que renovar (1264), en el orden del protocolo. */
export function estudiosPorRenovar(
  s: SolicitudParaAgrupar,
  hoy: string,
  vigencias: VigenciasMeses,
): EstudioPorRenovar[] {
  const estado = estadoVisible(s);
  const p = s.protocolo;
  if (!p || !hoy) return [];
  if (estado !== "en_cola" && estado !== "programada" && estado !== "suspendida") return [];
  const cirugia = estado === "programada" ? s.programada?.fecha : undefined;
  return PUNTOS_PROTOCOLO.flatMap((punto) => {
    const vence = venceEl(p[punto], vigencias[punto]);
    if (vence <= hoy) return [{ punto, texto: VENCIDO[punto] }];
    return cirugia && vence <= cirugia ? [{ punto, texto: VENCE_ANTES[punto] }] : [];
  });
}

/**
 * Por qué no sirve la fecha del estudio nuevo; null = sirve. Cortesía de la pantalla: la regla es la
 * de la base (app.fn_renovar_estudio_externa).
 */
export function problemaDeRenovacion(
  punto: PuntoProtocolo,
  fecha: string,
  anterior: string,
  hoy: string,
  vigencias: VigenciasMeses,
): string | null {
  if (fecha > hoy) return "Esa fecha es futura.";
  if (fecha <= anterior) return `Tiene que ser después del ${fechaDiaMes(anterior)}.`;
  const vence = venceEl(fecha, vigencias[punto]);
  return vence <= hoy ? `Con esa fecha también venció, el ${fechaDiaMes(vence)}.` : null;
}

/** Lo que el médico tiene que resolver, un renglón por cosa; vacío = nada. */
export function queNecesita(
  s: SolicitudParaAgrupar,
  hoy: string,
  vigencias: VigenciasMeses,
): string[] {
  const estado = estadoVisible(s);
  if (estado !== "en_cola" && estado !== "programada" && estado !== "suspendida") return [];
  const falta = estado === "suspendida" ? s.suspension?.queFalta?.trim() : null;
  return [
    ...(falta ? [`Falta: ${falta}`] : []),
    ...estudiosPorRenovar(s, hoy, vigencias).map((x) => x.texto),
  ];
}

export type ClaveGrupoSolicitudes = "tuyas" | "con_fecha" | "en_espera" | "terminadas";

export const TITULO_GRUPO: Record<ClaveGrupoSolicitudes, string> = {
  tuyas: "Necesita algo de ti",
  con_fecha: "Con fecha",
  en_espera: "En espera",
  terminadas: "Terminadas",
};

export interface GrupoSolicitudes<S> {
  clave: ClaveGrupoSolicitudes;
  solicitudes: { s: S; necesita: string[] }[];
}

/** Los grupos con algo dentro, en su orden; «Con fecha» va por fecha y los demás como llegan. */
export function agruparSolicitudes<S extends SolicitudParaAgrupar>(
  lista: readonly S[],
  hoy: string,
  vigencias: VigenciasMeses,
): GrupoSolicitudes<S>[] {
  const g: Record<ClaveGrupoSolicitudes, { s: S; necesita: string[] }[]> = {
    tuyas: [],
    con_fecha: [],
    en_espera: [],
    terminadas: [],
  };
  for (const s of lista) {
    const estado = estadoVisible(s);
    const necesita = queNecesita(s, hoy, vigencias);
    const clave: ClaveGrupoSolicitudes = necesita.length
      ? "tuyas"
      : estado === "programada"
        ? "con_fecha"
        : estado === "en_cola" || estado === "suspendida"
          ? "en_espera"
          : "terminadas";
    g[clave].push({ s, necesita });
  }
  g.con_fecha.sort((a, b) =>
    (a.s.programada?.fecha ?? "9999").localeCompare(b.s.programada?.fecha ?? "9999"),
  );
  return (Object.keys(g) as ClaveGrupoSolicitudes[])
    .filter((clave) => g[clave].length)
    .map((clave) => ({ clave, solicitudes: g[clave] }));
}
