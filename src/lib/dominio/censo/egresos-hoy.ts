/**
 * «Egresos de hoy» del censo (app.egresos_de_hoy, 0221): los egresos del día natural (00:00–24:00
 * en la zona de la unidad), con la hora REAL del egreso, la marca «registrado después» (0215) y
 * quién lo registró; y, marcados aparte, los REGISTRADOS hoy con hora real de un día anterior
 * («registrado hoy · salió ayer 23:10»): un egreso registrado tarde nunca queda invisible
 * (auditoría de cierre de Piso, hallazgo 7). Excluye el registro inválido. Solo lectura. El conteo
 * «Egresos» del pie del censo es el largo de esta lista (el impreso sigue con la bitácora de las
 * 07:00). La entrega de guardia lee lo mismo para su guardia (app.egresos_de_la_guardia).
 */
import { paredMerida } from "../fechas";
import type { PartesDiagnostico } from "./diagnostico";
import { ETIQUETA_EGRESO, ETIQUETA_MEDIO_EGRESO } from "./etiquetas";
import type { MedioEgreso, TipoEgreso } from "./tipos";

export interface EgresoDeHoy {
  estancia_id: string;
  /** La cama que tenía al egresar (null si no tenía). */
  cama: string | null;
  cama_ajena?: boolean;
  nombre: string;
  nss: string | null;
  nss_completo?: string | null;
  agregado?: string | null;
  diagnostico: PartesDiagnostico;
  egreso_tipo: Exclude<TipoEgreso, "registro_invalido">;
  egreso_medio: MedioEgreso | null;
  egreso_destino?: string | null;
  /** Hora real del egreso (la declarada). */
  egreso_en: string;
  /** Cuándo se registró (null en los anteriores a 0215). */
  egreso_capturado_en: string | null;
  registrado_despues: boolean | null;
  /** Hora real anterior al periodo (registrado en él): se marca aparte. */
  salio_antes?: boolean;
  /** Quién lo registró (null: la computadora del piso sin nombre, o anteriores a 0221). */
  registrado_por: { id: string; nombre: string | null } | null;
}

export interface EgresosDeHoy {
  /** Día natural (AAAA-MM-DD) en la zona de la unidad. */
  dia: string;
  desde: string;
  hasta: string;
  generado_en: string;
  egresos: EgresoDeHoy[];
}

/** «Alta», «Traslado a otra unidad · HGR 1», «Alta voluntaria», «Defunción». */
export function textoTipoEgreso(e: Pick<EgresoDeHoy, "egreso_tipo" | "egreso_destino">): string {
  const base = ETIQUETA_EGRESO[e.egreso_tipo];
  return e.egreso_tipo === "traslado" && e.egreso_destino?.trim()
    ? `${base} · ${e.egreso_destino.trim()}`
    : base;
}

/** «Por sus medios» / «Ambulancia» (nada en defunción). */
export function textoMedioEgreso(e: Pick<EgresoDeHoy, "egreso_medio">): string | null {
  return e.egreso_medio ? ETIQUETA_MEDIO_EGRESO[e.egreso_medio] : null;
}

/** «HH:MM» de la hora real del egreso. */
export function horaEgresoReal(e: Pick<EgresoDeHoy, "egreso_en">): string {
  return paredMerida(new Date(e.egreso_en)).slice(11, 16);
}

/**
 * La marca: «registrado hoy · salió ayer 23:10» si la hora real es de un día anterior al
 * periodo; «registrado después» si se registró más de 1 min después; null si no.
 */
export function marcaEgreso(
  e: Pick<EgresoDeHoy, "registrado_despues" | "salio_antes" | "egreso_en">,
  ahora: Date,
  periodo: "hoy" | "en la guardia" = "hoy",
): string | null {
  if (e.salio_antes) return `registrado ${periodo} · salió ${diaYHora(e.egreso_en, ahora)}`;
  return e.registrado_despues ? "registrado después" : null;
}

/** «ayer 23:10», «antier 06:09» o «28/11 23:10» (hora de Mérida). */
export function diaYHora(iso: string, ahora: Date): string {
  const pared = paredMerida(new Date(iso));
  const dia = pared.slice(0, 10);
  const hoy = paredMerida(ahora).slice(0, 10);
  const menos = (n: number) =>
    new Date(Date.parse(`${hoy}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const nombre =
    dia === hoy
      ? "hoy"
      : dia === menos(1)
        ? "ayer"
        : dia === menos(2)
          ? "antier"
          : `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  return `${nombre} ${pared.slice(11, 16)}`;
}

/** La defunción va en tono sobrio: sin color ni ícono que llame la atención. */
export function egresoSobrio(e: Pick<EgresoDeHoy, "egreso_tipo">): boolean {
  return e.egreso_tipo === "defuncion";
}
