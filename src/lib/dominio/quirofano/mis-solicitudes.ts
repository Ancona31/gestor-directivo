/**
 * «Mis solicitudes»: qué necesita algo del médico y los grupos del teléfono (maqueta de celular,
 * 23-dic): lo que necesita algo, lo que ya tiene fecha y lo que solo espera. Lógica sin pantalla.
 *
 * Necesita algo del médico (1416): lo que pidieron al suspenderla, o un estudio vencido (o que vence
 * antes de su cirugía). Ya internado, no: sus estudios se capturan en Piso. Las cerradas (operada,
 * cancelada, retirada) van al final.
 */
import { esActiva, protocoloDe, type PuntoVisto, type SolicitudServicio } from "./concentrado";
import { fechaDiaMes } from "./dia";
import { nombresDePuntos, venceEl, type PuntoProtocolo, type VigenciasMeses } from "./vigencias";

export const VENCIDO: Record<PuntoProtocolo, string> = {
  laboratorios: "Laboratorios vencidos",
  vpo: "Valoración preoperatoria vencida",
  vpa: "Valoración preanestésica vencida",
};
const VENCE_ANTES: Record<PuntoProtocolo, string> = {
  laboratorios: "Los laboratorios vencen antes de la cirugía",
  vpo: "La valoración preoperatoria vence antes de la cirugía",
  vpa: "La valoración preanestésica vence antes de la cirugía",
};

/** Los estudios que hay que actualizar (los que faltan de nuevo o ya no valen), en su orden. */
export function porActualizar(s: SolicitudServicio, hoy: string): PuntoVisto[] {
  return protocoloDe(s, hoy).puntos.filter((p) => p.estado === "vencido");
}

/** Lo que se escribió que falta al suspenderla, además de los estudios. */
export const notaDeFalta = (s: SolicitudServicio): string | null =>
  s.estado === "suspendida" && !s.estudios?.piso ? s.queFalta?.trim() || null : null;

/** Lo que el médico tiene que resolver, un renglón por cosa; vacío = nada. */
export function queNecesita(s: SolicitudServicio, hoy: string): string[] {
  const nota = notaDeFalta(s);
  const estudios = porActualizar(s, hoy);
  const faltan = estudios.filter((x) => x.falta).map((x) => x.punto);
  return [
    ...(faltan.length ? [`Falta: ${nombresDePuntos(faltan)}`] : []),
    ...(nota ? [`Falta: ${nota}`] : []),
    ...estudios
      .filter((x) => !x.falta)
      .map((x) => (x.antesDeLaCirugia ? VENCE_ANTES : VENCIDO)[x.punto]),
  ];
}

/**
 * Por qué no sirve la fecha del estudio; null = sirve. La misma que ya tenía sirve (para agregarle un
 * archivo) mientras siga vigente y no se haya pedido uno nuevo. Cortesía de la pantalla: la regla es
 * la de la base (app.fn_renovar_estudios_externa).
 */
export function problemaDeRenovacion(
  punto: PuntoProtocolo,
  fecha: string,
  anterior: string,
  hoy: string,
  vigencias: VigenciasMeses,
  falta = false,
): string | null {
  if (fecha > hoy) return "Esa fecha es futura.";
  const vence = venceEl(fecha, vigencias[punto]);
  if (fecha < anterior || (fecha === anterior && (falta || vence <= hoy)))
    return `Tiene que ser después del ${fechaDiaMes(anterior)}.`;
  return vence <= hoy ? `Con esa fecha también venció, el ${fechaDiaMes(vence)}.` : null;
}

export type ClaveGrupoSolicitudes = "tuyas" | "con_fecha" | "en_espera" | "terminadas";

export const TITULO_GRUPO: Record<ClaveGrupoSolicitudes, string> = {
  tuyas: "Necesita algo de ti",
  con_fecha: "Con fecha",
  en_espera: "En espera",
  terminadas: "Terminadas",
};

export interface GrupoSolicitudes {
  clave: ClaveGrupoSolicitudes;
  solicitudes: { s: SolicitudServicio; necesita: string[] }[];
}

/**
 * Los grupos con algo dentro, en su orden; «Con fecha» va por fecha y los demás como llegan. Con
 * `comoLlegan` (se eligió un orden), también «Con fecha».
 */
export function agruparSolicitudes(
  lista: readonly SolicitudServicio[],
  hoy: string,
  comoLlegan = false,
): GrupoSolicitudes[] {
  const g: Record<ClaveGrupoSolicitudes, GrupoSolicitudes["solicitudes"]> = {
    tuyas: [],
    con_fecha: [],
    en_espera: [],
    terminadas: [],
  };
  for (const s of lista) {
    const necesita = queNecesita(s, hoy);
    const clave: ClaveGrupoSolicitudes = necesita.length
      ? "tuyas"
      : s.estado === "programada"
        ? "con_fecha"
        : esActiva(s)
          ? "en_espera"
          : "terminadas";
    g[clave].push({ s, necesita });
  }
  if (!comoLlegan)
    g.con_fecha.sort((a, b) =>
      (a.s.fechaCirugia ?? "9999").localeCompare(b.s.fechaCirugia ?? "9999"),
    );
  return (Object.keys(g) as ClaveGrupoSolicitudes[])
    .filter((clave) => g[clave].length)
    .map((clave) => ({ clave, solicitudes: g[clave] }));
}
