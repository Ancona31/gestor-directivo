/**
 * Pendientes que cierran su ciclo con un formato (docs/decisiones/2026-12-03-pendientes-con-formato.md;
 * 0401). Todo pendiente que consiste en PEDIR algo tiene dos tiempos:
 *
 *  1. «pedir»: su acción principal es «Imprimir solicitud» (la hoja de su formato, con folio); al
 *     lado, discreta, «Ya la entregué sin imprimir». Cualquiera de las dos registra el primer tiempo.
 *  2. «recabar»: el MISMO pendiente (misma antigüedad) cambia de texto y espera el resultado. Se
 *     cierra con su captura donde existe (laboratorios, valoración apto/no apto), con «Ya se
 *     transfundió» (transfundir) o con «Ya está» y una nota opcional (los demás).
 *
 * La fase no vive en la fila del pendiente: llega aparte (`app.solicitudes_de_pendientes()`) y se
 * junta con cada pendiente como `solicitud`. Los «¿Ya se tomaron?» (labs_tomados) que nacieron antes
 * de 0401 se leen como el segundo tiempo de los laboratorios.
 *
 * Puro.
 */
import type { TipoPendiente } from "./tipos";
import { donacionDe, esEscrito, RECABAR_ESCRITO } from "./pedido";
import { YA_LLEGO_MATERIAL } from "./material";
import {
  capturadoDelLaboratorio,
  estudiosDePendiente,
  faltaDelLaboratorio,
} from "./estudios-pendiente";

export type TiempoPendiente = "pedir" | "recabar";

/** Cómo se cierra el segundo tiempo. */
export type CierreSolicitud =
  "laboratorios" | "valoracion" | "transfusion" | "donadores" | "ya_esta";

/** Formato imprimible del ciclo (mismos nombres que `src/lib/dominio/formatos`). */
export type FormatoCiclo =
  | "estudios"
  | "servicios"
  | "referencia"
  | "hoja_quirurgica"
  | "consentimiento"
  | "material"
  | "transfusion";

export interface CicloDeSolicitud {
  formato: FormatoCiclo;
  /** Texto del segundo tiempo (el primero es la etiqueta de siempre). */
  recabar: string;
  cierre: CierreSolicitud;
  /** Lo que se confirma en el segundo tiempo cuando no es «Ya está» (su botón y su aviso). */
  confirmar?: string;
}

/**
 * Los pendientes de solicitud, su hoja, su texto al recabar y cómo se cierran (misma lista que
 * `app.tipos_de_solicitud()`; la hoja es la primera de `app.formatos_de_pendiente`).
 */
export const CICLO_DE_SOLICITUD: Partial<Record<TipoPendiente, CicloDeSolicitud>> = {
  labs_prequirurgicos: {
    formato: "estudios",
    recabar: "Recabar laboratorios",
    cierre: "laboratorios",
  },
  actualizar_labs: { formato: "estudios", recabar: "Recabar laboratorios", cierre: "laboratorios" },
  tomar_tsh: { formato: "estudios", recabar: "Recabar TSH", cierre: "laboratorios" },
  hb_posquirurgica: {
    formato: "estudios",
    recabar: "Recabar Hb posquirúrgica",
    cierre: "laboratorios",
  },
  lab_especial: { formato: "estudios", recabar: "Recabar laboratorio especial", cierre: "ya_esta" },
  rx_lesion: {
    formato: "estudios",
    recabar: "Recabar radiografía de la lesión",
    cierre: "ya_esta",
  },
  rx_torax: { formato: "estudios", recabar: "Recabar tele de tórax", cierre: "ya_esta" },
  rx_control: { formato: "estudios", recabar: "Recabar estudio de imagen", cierre: "ya_esta" },
  // Lo pide un valorador (0460): ecocardiograma con 4-30-200 a electrodiagnóstico; los demás, la
  // hoja que se eligió al capturarlo (4-30-200 o 4-30-8), guardada en `datos.formato`.
  estudio_gabinete: { formato: "servicios", recabar: "Recabar estudio", cierre: "ya_esta" },
  ecg: { formato: "servicios", recabar: "Recabar electrocardiograma", cierre: "ya_esta" },
  vpo: {
    formato: "servicios",
    recabar: "Revisar si ya está la valoración (VPO)",
    cierre: "valoracion",
  },
  vpa: {
    formato: "servicios",
    recabar: "Revisar si ya está la valoración (VPA)",
    cierre: "valoracion",
  },
  // Ángel (u2): con su servicio y «¿Dentro o fuera de la unidad?»: dentro → 4-30-200 (de fábrica);
  // fuera → 4-30-8, guardada en `datos.formato` (como el estudio de gabinete).
  interconsulta: {
    formato: "servicios",
    recabar: "Revisar si ya contestó la interconsulta",
    cierre: "ya_esta",
  },
  otra_unidad: {
    formato: "referencia",
    recabar: "Esperar respuesta de la unidad",
    cierre: "ya_esta",
  },
  transfundir: {
    formato: "transfusion",
    recabar: "Transfundir · en espera de paquetes",
    cierre: "transfusion",
  },
  hoja_quirurgica: {
    formato: "hoja_quirurgica",
    recabar: "Entregar hoja quirúrgica a quirófano",
    cierre: "ya_esta",
  },
  consentimiento: {
    formato: "consentimiento",
    recabar: "Recabar firma del consentimiento",
    cierre: "ya_esta",
  },
  // El primer tiempo ya no imprime nada: tocarlo abre el panel de material y elegirlo cierra el
  // pendiente (Ángel, 23 dic; `abreMaterial` en material.ts). El segundo tiempo es
  // solo de «Algo lo detiene · Material no disponible» (1295) y de los que ya estaban en él: se
  // confirma que llegó.
  material_osteosintesis: {
    formato: "material",
    recabar: "Confirmar que llegó el material",
    cierre: "ya_esta",
    confirmar: YA_LLEGO_MATERIAL,
  },
  // Ángel (t5, u2): los donadores llevan su «Solicitud de donación» (la hoja de hemoderivados con
  // «Se requieren N paquetes globulares · gestionar donación de sangre»); ya no comparten la de
  // «Transfundir» (0566). Se imprime y se dice cuántos llegaron (1501).
  donadores: {
    formato: "transfusion",
    recabar: "Confirmar donadores",
    cierre: "donadores",
  },
};

export const TIPOS_DE_SOLICITUD = Object.keys(CICLO_DE_SOLICITUD) as TipoPendiente[];

export function esDeSolicitud(t: TipoPendiente): boolean {
  return t in CICLO_DE_SOLICITUD;
}

/**
 * La hoja del primer tiempo de un pendiente: la elegida al pedirlo (`datos.formato`: la
 * interconsulta fuera de la unidad o el estudio de gabinete con la 4-30-8) o la de su tipo. Igual
 * que `app.formato_de_primer_tiempo` (0540).
 */
export function formatoDelPrimerTiempo(p: {
  tipo: TipoPendiente;
  datos?: unknown;
}): FormatoCiclo | null {
  const c = CICLO_DE_SOLICITUD[p.tipo];
  if (!c) return null;
  const elegido = (p.datos as { formato?: unknown } | null | undefined)?.formato;
  if (
    (p.tipo === "interconsulta" || p.tipo === "estudio_gabinete") &&
    (elegido === "servicios" || elegido === "referencia")
  )
    return elegido;
  return c.formato;
}

/** El primer tiempo de un pendiente de solicitud, ya cumplido (`app.solicitudes_de_pendientes`). */
export interface SolicitudPendiente {
  /** La impresión misma: lo que «No se imprimió» regresa es esta, no la última del pendiente (1522). */
  id?: string | null;
  /** Quien mira puede decir «No se imprimió»: quien la imprimió o el jefe (lo decide la base). */
  regresa?: boolean;
  modo: "impresa" | "sin_imprimir";
  folio: number | null;
  formato: FormatoCiclo | null;
  /** Hoja emitida (para reimprimir). */
  formatoEmitidoId: string | null;
  /** Desde cuándo está en «recabar» (ISO). */
  desde: string;
  /** Quién la registró. */
  por: { id: string; nombre: string; grado: string | null } | null;
}

/** La hoja con folio de un pendiente que volvió a «Falta pedir»: es la que se vuelve a mandar (1522). */
export interface HojaRegresada {
  id: string;
  folio: number | null;
  formato: FormatoCiclo;
  /** Quién dijo que no se imprimió, y cuándo (ISO). */
  por: SolicitudPendiente["por"];
  en: string;
}

/** Una impresión que se puede regresar: su id y el de su hoja. */
export interface ImpresionQueRegresa {
  solicitudId: string;
  hojaId: string;
}

/** «No se imprimió», si quien mira puede decirlo; null si no se imprimió con Argus o no le toca. */
export function impresionQueRegresa(
  s: SolicitudPendiente | null | undefined,
): ImpresionQueRegresa | null {
  return s?.regresa && s.modo === "impresa" && s.id && s.formatoEmitidoId
    ? { solicitudId: s.id, hojaId: s.formatoEmitidoId }
    : null;
}

/** Cuánto tiempo el círculo pregunta si la hoja salió antes de dar por recabado (Ángel, 26 dic). */
export const MINUTOS_RECIEN_IMPRESA = 10;

/** Se acaba de imprimir y quien mira la puede regresar: el círculo pregunta antes de seguir. */
export function recienImpresa(
  s: SolicitudPendiente | null | undefined,
  ahora: Date,
): ImpresionQueRegresa | null {
  const i = impresionQueRegresa(s);
  if (!i) return null;
  return ahora.getTime() - Date.parse(s!.desde) < MINUTOS_RECIEN_IMPRESA * 60_000 ? i : null;
}

/** El tiempo de un pendiente; null si no es de solicitud. */
export function tiempoDe(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
}): TiempoPendiente | null {
  // «¿Ya se tomaron?» de antes de 0401: es el segundo tiempo de los laboratorios.
  if (p.tipo === "labs_tomados") return "recabar";
  if (!esDeSolicitud(p.tipo)) return null;
  return p.solicitud ? "recabar" : "pedir";
}

/** Lo que se lee de un pendiente en su primer tiempo: «Falta pedir»; el material se elige. */
export function faltaDelPrimerTiempo(p: {
  tipo: TipoPendiente;
  hojaRegresada?: HojaRegresada | null;
}): string {
  if (p.tipo === "material_osteosintesis") return "Falta elegir";
  // Se imprimió y no salió: sale con la misma hoja, sin gastar otro folio.
  const h = p.hojaRegresada;
  return h
    ? `Falta pedir · la hoja ya tiene ${h.folio ? folioCorto(h.folio) : "folio"}`
    : "Falta pedir";
}

/** Cómo se cierra el segundo tiempo de un pendiente (labs_tomados: con los resultados). */
export function cierreDe(t: TipoPendiente): CierreSolicitud {
  if (t === "labs_tomados") return "laboratorios";
  return CICLO_DE_SOLICITUD[t]?.cierre ?? "ya_esta";
}

/** Lo que se recaba y se ve en una foto: las radiografías, la tomografía y los estudios de gabinete. */
const IMAGENES = ["rx_lesion", "rx_torax", "rx_control", "ecg", "estudio_gabinete"] as const;
export type TipoDeImagen = (typeof IMAGENES)[number];
export const esDeImagen = (t: TipoPendiente): t is TipoDeImagen =>
  (IMAGENES as readonly TipoPendiente[]).includes(t);

/**
 * Recabar una imagen abre la hoja de fotos: cámara o galería, y al guardar queda hecho (Ángel, 26 dic). «vistas»: AP,
 * lateral o cortes (lesión y control, lo que admite la base); «una»: la foto sola. null: no es una imagen por recabar.
 */
export function fotoAlRecabar(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
}): "vistas" | "una" | null {
  if (!esDeImagen(p.tipo) || tiempoDe(p) !== "recabar") return null;
  return p.tipo === "rx_lesion" || p.tipo === "rx_control" ? "vistas" : "una";
}

/**
 * ¿Guardar su foto, desde donde sea, lo deja hecho? La radiografía, siempre: la foto es el estudio. El electrocardiograma
 * y el de gabinete, ya pedidos: antes, la foto puede ser de la solicitud.
 */
export const cierraConSuFoto = (p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
}): boolean =>
  fotoAlRecabar(p) !== null ||
  (p.tipo !== "ecg" && p.tipo !== "estudio_gabinete" && esDeImagen(p.tipo));

/**
 * Recabar algo sin números y que no es una imagen (la firma): se da por recabado con un toque, sin hoja (Ángel, 26 dic).
 * Los laboratorios, la valoración, los paquetes, los donadores, el laboratorio especial y las imágenes conservan la suya.
 */
export function seRecabaConUnToque(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
  exigeFoto?: boolean;
}): boolean {
  return (
    tiempoDe(p) === "recabar" &&
    cierreDe(p.tipo) === "ya_esta" &&
    p.tipo !== "lab_especial" &&
    !esDeImagen(p.tipo) &&
    !p.exigeFoto
  );
}

/** Los donadores ya pedidos: se completan diciendo cuántos paquetes llegaron, nunca con un toque (pedido 127 e). */
export const preguntaCuantosLlegaron = (p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
}): boolean => cierreDe(p.tipo) === "donadores" && tiempoDe(p) === "recabar";

/** Texto del segundo tiempo; null si el pendiente no está en «recabar». */
export function textoRecabar(p: {
  tipo: TipoPendiente;
  descripcion: string | null;
  solicitud?: SolicitudPendiente | null;
  datos?: unknown;
}): string | null {
  if (tiempoDe(p) !== "recabar") return null;
  if (p.tipo === "labs_tomados") return "Recabar laboratorios";
  const c = CICLO_DE_SOLICITUD[p.tipo];
  if (!c) return null;
  const desc = p.descripcion?.trim();
  // El de una detención (1295): lo que se espera ya se ve en el material del paciente.
  if ((p.datos as { confirma_llegada?: unknown } | null | undefined)?.confirma_llegada)
    return c.recabar;
  if (p.tipo === "transfundir") {
    const estado =
      p.solicitud?.modo === "impresa"
        ? "solicitud impresa, en espera de paquetes"
        : "solicitud entregada, en espera de paquetes";
    // Escrita (n1): su texto, para que se sepa qué se transfunde.
    return desc && esEscrito(p.datos) ? `${desc} · ${estado}` : `Transfundir · ${estado}`;
  }
  // Escrito a mano con su categoría (u2): su texto es su nombre.
  const verbo = RECABAR_ESCRITO[p.tipo];
  // «Laboratorio» con estudios marcados (0962): por partes, dice lo que falta y lo ya capturado.
  const est = estudiosDePendiente(p);
  if (desc && est && capturadoDelLaboratorio(est)) {
    return [desc, faltaDelLaboratorio(est), capturadoDelLaboratorio(est)]
      .filter(Boolean)
      .join(" · ");
  }
  if (desc && verbo && esEscrito(p.datos)) return `${verbo}: ${desc}`;
  if (desc && p.tipo === "interconsulta") return `${c.recabar} a ${desc}`;
  if (p.tipo === "donadores") {
    const d = donacionDe(p.datos);
    if (d)
      return `${c.recabar} · ${d.paquetes} ${d.paquetes === 1 ? "paquete globular" : "paquetes globulares"}`;
  }
  // Lo que se pidió con su texto (laboratorio especial, estudio de imagen…).
  if (desc && p.tipo !== "labs_prequirurgicos") return `${c.recabar}: ${desc}`;
  return c.recabar;
}

/** «folio 000012» (como lo imprime la hoja). */
export function folioCorto(folio: number): string {
  return `folio ${String(folio).padStart(6, "0")}`;
}

/** «R1 Tun» / «Dra. Cámara»: el apellido con su grado. */
function quienCorto(por: SolicitudPendiente["por"]): string | null {
  if (!por) return null;
  const partes = por.nombre.trim().split(/\s+/);
  const titulo = /^(dr|dra)\.?$/i.test(partes[0] ?? "") ? `${partes[0]} ` : "";
  const resto = titulo ? partes.slice(1) : partes;
  // Apellido paterno: el penúltimo si hay más de dos palabras, si no el último.
  const apellido = resto.length > 2 ? resto[resto.length - 2] : (resto[resto.length - 1] ?? "");
  return [por.grado, `${titulo}${apellido}`.trim()].filter(Boolean).join(" ") || null;
}

/**
 * «Solicitud impresa · folio 000012 · R1 Tun» o «Entregada sin hoja de Argus · R1 Tun»: lo que se
 * lee debajo de un pendiente en «recabar». Sin hora: quien lo pinta agrega «desde hace…».
 */
export function detalleSolicitud(s: SolicitudPendiente, tipo?: TipoPendiente): string {
  const quien = quienCorto(s.por);
  const que =
    s.modo === "impresa"
      ? ["Solicitud impresa", s.folio ? folioCorto(s.folio) : null].filter(Boolean).join(" · ")
      : tipo === "material_osteosintesis"
        ? "Material guardado"
        : "Entregada sin hoja de Argus";
  return quien ? `${que} · ${quien}` : que;
}

/**
 * Las solicitudes como las devuelve la base (`app.solicitudes_de_pendientes`), por pendiente. Lo
 * que no tenga la forma esperada se descarta. Nunca falla.
 */
export function solicitudesPorPendiente(entrada: unknown): Map<string, SolicitudPendiente> {
  const salida = new Map<string, SolicitudPendiente>();
  if (!Array.isArray(entrada)) return salida;
  for (const x of entrada) {
    const id = (x as { pendiente_id?: unknown } | null | undefined)?.pendiente_id;
    const solicitud = solicitudDesdeBase(x);
    if (typeof id === "string" && solicitud) salida.set(id, solicitud);
  }
  return salida;
}

/** De la misma lectura, las hojas de lo que volvió a «Falta pedir» (`modo: "regresada"`), por pendiente. */
export function hojasRegresadasPorPendiente(entrada: unknown): Map<string, HojaRegresada> {
  const salida = new Map<string, HojaRegresada>();
  if (!Array.isArray(entrada)) return salida;
  for (const x of entrada) {
    const f = (x ?? {}) as Record<string, unknown>;
    if (
      f.modo !== "regresada" ||
      typeof f.pendiente_id !== "string" ||
      typeof f.formato_emitido_id !== "string" ||
      typeof f.formato !== "string" ||
      typeof f.desde !== "string"
    )
      continue;
    salida.set(f.pendiente_id, {
      id: f.formato_emitido_id,
      folio: typeof f.folio === "number" ? f.folio : null,
      formato: f.formato as FormatoCiclo,
      por: personaDeBase(f.por),
      en: f.desde,
    });
  }
  return salida;
}

function personaDeBase(x: unknown): SolicitudPendiente["por"] {
  const por = x as Record<string, unknown> | null | undefined;
  return por && typeof por.id === "string" && typeof por.nombre === "string"
    ? { id: por.id, nombre: por.nombre, grado: typeof por.grado === "string" ? por.grado : null }
    : null;
}

/** Una solicitud como la devuelve la base; null si no tiene la forma esperada. */
export function solicitudDesdeBase(x: unknown): SolicitudPendiente | null {
  if (!x || typeof x !== "object") return null;
  const f = x as Record<string, unknown>;
  if (typeof f.desde !== "string") return null;
  if (f.modo !== "impresa" && f.modo !== "sin_imprimir") return null;
  return {
    ...(typeof f.id === "string" ? { id: f.id } : {}),
    ...(f.regresa === true ? { regresa: true } : {}),
    modo: f.modo,
    folio: typeof f.folio === "number" ? f.folio : null,
    formato: typeof f.formato === "string" ? (f.formato as FormatoCiclo) : null,
    formatoEmitidoId: typeof f.formato_emitido_id === "string" ? f.formato_emitido_id : null,
    desde: f.desde,
    por: personaDeBase(f.por),
  };
}

/**
 * Desde cuándo está un pendiente en su tiempo actual: en «recabar», desde la solicitud (los
 * «¿Ya se tomaron?» viejos, desde que nacieron); en «pedir», desde que nació.
 */
export function desdeDelTiempo(p: {
  tipo: TipoPendiente;
  nacio_en?: string;
  creado_en: string;
  solicitud?: SolicitudPendiente | null;
}): string {
  if (p.solicitud) return p.solicitud.desde;
  return p.nacio_en ?? p.creado_en;
}

/** Horas que una solicitud lleva sin recabarse para que el jefe la vea atorada. */
export const HORAS_SOLICITUD_ATORADA = 12;

/** Pendiente en «recabar» desde hace más de `horas`. */
export function solicitudAtorada(
  p: {
    tipo: TipoPendiente;
    nacio_en?: string;
    creado_en: string;
    solicitud?: SolicitudPendiente | null;
  },
  ahora: Date,
  horas = HORAS_SOLICITUD_ATORADA,
): boolean {
  if (tiempoDe(p) !== "recabar") return false;
  return ahora.getTime() - Date.parse(desdeDelTiempo(p)) >= horas * 3_600_000;
}
