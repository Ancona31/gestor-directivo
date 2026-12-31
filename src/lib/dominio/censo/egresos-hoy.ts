/**
 * «Egresos de hoy» del censo (app.egresos_de_hoy, 0221): los egresos desde el último corte (de 07:00 a
 * 07:00 en la zona de la unidad; 1376), con la hora REAL del egreso, la marca «registrado después» (0215) y
 * quién lo registró; y, marcados aparte, los REGISTRADOS después del corte con hora real de antes
 * («registrado hoy · salió ayer 23:10»): un egreso registrado tarde nunca queda invisible
 * (auditoría de cierre de Piso, hallazgo 7). Excluye el registro inválido. Solo lectura. El conteo
 * «Egresos» del pie del censo es el largo de esta lista (el impreso va con la bitácora, también de
 * las 07:00). La entrega de guardia lee lo mismo para su guardia (app.egresos_de_la_guardia).
 */
import { paredEnZona } from "../fechas";
import type { PartesDiagnostico } from "./diagnostico";
import { abreviaturaEspera, type EsperaCama } from "./espera";
import { ETIQUETA_EGRESO, ETIQUETA_MEDIO_EGRESO } from "./etiquetas";
import { textoEgresoCambioServicio } from "./conjunto";
import type { MedioEgreso, TipoEgreso } from "./tipos";

export interface EgresoDeHoy {
  estancia_id: string;
  /** La cama que tenía al egresar (null si no tenía). */
  cama: string | null;
  cama_ajena?: boolean;
  /** Egresó esperando cama (0410): dónde esperaba. null o ausente si no. */
  espera?: Pick<EsperaCama, "lugar" | "detalle"> | null;
  nombre: string;
  nss: string | null;
  nss_completo?: string | null;
  agregado?: string | null;
  diagnostico: PartesDiagnostico;
  egreso_tipo: Exclude<TipoEgreso, "registro_invalido">;
  egreso_medio: MedioEgreso | null;
  egreso_destino?: string | null;
  /** Pasa a otro servicio (0556): su cama allá, si se anotó. */
  egreso_cama_destino?: string | null;
  /** Hora real del egreso (la declarada). */
  egreso_en: string;
  /** Cuándo se registró (null en los anteriores a 0215). */
  egreso_capturado_en: string | null;
  registrado_despues: boolean | null;
  /** Hora real anterior al periodo (registrado en él): se marca aparte. */
  salio_antes?: boolean;
  /** Quién lo registró (null: la computadora del piso sin nombre, o anteriores a 0221). */
  registrado_por: { id: string; nombre: string | null } | null;
  /**
   * Cómo lo regresa al censo quien mira (1376, lo decide la base): «directo» el propio, «confirmar» el de otra persona,
   * «motivo» el jefe pasado el corte; null o ausente, no puede.
   */
  deshacer?: "directo" | "confirmar" | "motivo" | null;
}

/** Motivos de un toque para regresar un egreso pasado el corte; «Otro» pide el texto. */
export const MOTIVOS_DESHACER_EGRESO = ["Se egresó por error", "No se fue"] as const;

/** Cuándo se registró: con eso la base sabe cuál egreso se vio (como app.fn_deshacer_egreso). */
export const egresoVisto = (e: Pick<EgresoDeHoy, "egreso_capturado_en" | "egreso_en">): string =>
  e.egreso_capturado_en ?? e.egreso_en;

/** «Lo egresó Dra. Ficticia a las 13:40.» La hora en que se registró, en la zona de la unidad. */
export function textoQuienEgreso(
  e: Pick<EgresoDeHoy, "registrado_por" | "egreso_capturado_en" | "egreso_en">,
  zona?: string | null,
): string {
  const hora = paredEnZona(new Date(egresoVisto(e)), zona).slice(11, 16);
  return `Lo egresó ${e.registrado_por?.nombre ?? "otra persona"} a las ${hora}.`;
}

/** Al regresar, la cama que tenía y ya ocupa otro paciente (la base lo deja en espera); null si volvió a la suya o no tenía. */
export const camaQuePerdio = (
  antes: { cama: string | null },
  ahora: string | null,
): string | null => (antes.cama && !ahora ? antes.cama : null);

export interface EgresosDeHoy {
  /** El día de guardia (AAAA-MM-DD) en la zona de la unidad: antes de las 07:00 es el de ayer (1376). */
  dia: string;
  /**
   * Zona IANA de la unidad con la que la base calculó el periodo (0280). La hora y el «hoy/ayer»
   * se pintan con ella; sin ella (respuesta anterior a 0280), la de fábrica.
   */
  zona?: string | null;
  desde: string;
  hasta: string;
  generado_en: string;
  egresos: EgresoDeHoy[];
  /** Solo al jefe: los registrados en la guardia anterior. Pasado el corte solo él puede regresarlos; no se cuentan (1376). */
  antes_del_corte?: EgresoDeHoy[];
}

/** Cuál egreso es, no solo de quién: el mismo paciente puede volver a egresar. */
export const claveEgreso = (
  e: Pick<EgresoDeHoy, "estancia_id" | "egreso_capturado_en" | "egreso_en">,
): string => `${e.estancia_id} ${egresoVisto(e)}`;

/**
 * Entre dos lecturas, ¿lo único que cambió es que se fueron los que regresó quien mira (`mios`, por `claveEgreso`)? Si
 * con ellos cambió, llegó o se fue otro, no: es ajeno.
 */
export function soloSeFueronLosMios(
  antes: EgresosDeHoy | null,
  ahora: EgresosDeHoy | null,
  mios: ReadonlySet<string>,
): boolean {
  if (!antes || !ahora) return false;
  let seFue = false;
  const quedan = (lista: readonly EgresoDeHoy[] = []) =>
    lista.filter((e) => {
      const mio = mios.has(claveEgreso(e));
      seFue ||= mio;
      return !mio;
    });
  const eran = [quedan(antes.egresos), quedan(antes.antes_del_corte)];
  return (
    seFue && JSON.stringify(eran) === JSON.stringify([ahora.egresos, ahora.antes_del_corte ?? []])
  );
}

/**
 * «Alta», «Traslado a otra unidad · HGR 1», «Alta voluntaria», «Defunción», «Pasa a Medicina
 * Interna · cama MI-214».
 */
export function textoTipoEgreso(
  e: Pick<EgresoDeHoy, "egreso_tipo" | "egreso_destino"> &
    Partial<Pick<EgresoDeHoy, "egreso_cama_destino">>,
): string {
  if (e.egreso_tipo === "cambio_servicio")
    return textoEgresoCambioServicio(e.egreso_destino ?? null, e.egreso_cama_destino);
  const base = ETIQUETA_EGRESO[e.egreso_tipo];
  return e.egreso_tipo === "traslado" && e.egreso_destino?.trim()
    ? `${base} · ${e.egreso_destino.trim()}`
    : base;
}

/** «Por sus medios» / «Ambulancia» (nada en defunción). */
export function textoMedioEgreso(e: Pick<EgresoDeHoy, "egreso_medio">): string | null {
  return e.egreso_medio ? ETIQUETA_MEDIO_EGRESO[e.egreso_medio] : null;
}

/** «HH:MM» de la hora real del egreso, en la zona de la unidad. */
export function horaEgresoReal(e: Pick<EgresoDeHoy, "egreso_en">, zona?: string | null): string {
  return paredEnZona(new Date(e.egreso_en), zona).slice(11, 16);
}

/**
 * La marca: «registrado hoy · salió ayer 23:10» si la hora real es de un día anterior al
 * periodo; «registrado después» si se registró más de 1 min después; null si no.
 */
export function marcaEgreso(
  e: Pick<EgresoDeHoy, "registrado_despues" | "salio_antes" | "egreso_en">,
  ahora: Date,
  periodo: "hoy" | "en la guardia" = "hoy",
  zona?: string | null,
): string | null {
  if (e.salio_antes) return `registrado ${periodo} · salió ${diaYHora(e.egreso_en, ahora, zona)}`;
  return e.registrado_despues ? "registrado después" : null;
}

/**
 * «ayer 23:10», «antier 06:09» o «28/11 23:10», en la zona de la unidad (la que manda la base con
 * la lista, la misma con la que calculó «hoy»): el día y la hora no se contradicen con la lista.
 */
export function diaYHora(iso: string, ahora: Date, zona?: string | null): string {
  const pared = paredEnZona(new Date(iso), zona);
  const dia = pared.slice(0, 10);
  const hoy = paredEnZona(ahora, zona).slice(0, 10);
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

/** La cama del egreso como se lee: la cama, «URG»/«REC» si egresó esperando cama, o «Sin cama». */
export function camaDelEgreso(e: Pick<EgresoDeHoy, "cama" | "espera">): string {
  return e.cama ?? (e.espera ? abreviaturaEspera(e.espera) : "Sin cama");
}
