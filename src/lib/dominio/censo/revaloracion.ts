/**
 * La valoración no caduca (decisión del 3 dic, punto 4): a los 30 días AVISA y deja «Pedir
 * revaloración» a un toque, pero no bloquea nada. Si el paciente se opera y hay que operarlo otra
 * vez pronto, la misma valoración le sirve (salvo evento adverso). Puro.
 */
import type { ValoracionVigente } from "./tipos";

/** Días con que una valoración apta empieza a avisar. */
export const DIAS_AVISO_VALORACION = 30;

export interface AvisoValoracionAntigua {
  tipo: "vpo" | "vpa";
  /** Días de calendario desde la valoración. */
  dias: number;
  /** «VPO de hace 34 días». */
  texto: string;
}

const DIA_MS = 86_400_000;

/**
 * Las valoraciones aptas (con o sin recomendaciones) de 30 días o más, sin una revaloración ya
 * abierta. `hoy` es la fecha de calendario del servicio (AAAA-MM-DD), no el reloj del aparato.
 */
export function valoracionesAntiguas(
  valoraciones: { vpo: ValoracionVigente | null; vpa: ValoracionVigente | null } | undefined,
  hoy: string,
  abiertas: { vpo?: boolean; vpa?: boolean } = {},
): AvisoValoracionAntigua[] {
  const out: AvisoValoracionAntigua[] = [];
  for (const tipo of ["vpo", "vpa"] as const) {
    const v = valoraciones?.[tipo];
    if (!v || abiertas[tipo]) continue;
    if (v.resultado !== "apto" && v.resultado !== "apto_con_recomendaciones") continue;
    const dias = Math.round(
      (Date.parse(`${hoy.slice(0, 10)}T00:00:00Z`) -
        Date.parse(`${v.fecha.slice(0, 10)}T00:00:00Z`)) /
        DIA_MS,
    );
    if (!Number.isFinite(dias) || dias < DIAS_AVISO_VALORACION) continue;
    out.push({ tipo, dias, texto: `${tipo.toUpperCase()} de hace ${dias} días` });
  }
  return out;
}
