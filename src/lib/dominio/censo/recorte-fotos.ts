import type { TipoAdjunto } from "./laboratorios";
import type { TipoPendiente } from "./tipos";

/**
 * Con qué modo abre el recorte de una foto (Ángel, 18 dic: «papel con los cuatro puntos como hoy,
 * estudios con marco recto»; y que se ajuste igual en todos lados):
 *  - "hoja": cuatro puntos con la hoja detectada al abrir (documentos en papel).
 *  - "marco": marco recto (estudios de imagen y fotos que no son un papel, como una herida).
 * La regla vive solo aquí; cada lugar que toma una foto dice QUÉ fotografía y la usa.
 */
export type ModoRecorte = "marco" | "hoja";

/** Lo que se fotografía fuera de un pendiente: un adjunto, la hoja de laboratorio o un formato. */
export type FotoSinPendiente = TipoAdjunto | "hoja_laboratorio" | "formato_egreso";

/** Lo que se fotografía: el tipo del pendiente (su evidencia) o lo que se adjunta sin pendiente. */
export type QueSeFotografia = TipoPendiente | FotoSinPendiente;

/**
 * Por tipo de pendiente. Marco: los estudios de imagen y la curación (foto de la herida). Todo lo
 * demás es (o puede ser) un papel y se queda en la hoja; los dudosos también (abajo, «dudoso»).
 */
const POR_PENDIENTE: Record<TipoPendiente, ModoRecorte> = {
  // Estudios de imagen: la foto de la placa o de la pantalla.
  rx_lesion: "marco",
  rx_torax: "marco",
  rx_control: "marco",
  // La herida: no es un papel.
  curacion: "marco",
  // Papel: valoraciones, electrocardiograma, laboratorios, formatos impresos.
  vpo: "hoja",
  vpa: "hoja",
  ecg: "hoja",
  labs_prequirurgicos: "hoja",
  labs_tomados: "hoja",
  tomar_tsh: "hoja",
  hb_posquirurgica: "hoja",
  actualizar_labs: "hoja",
  lab_especial: "hoja",
  interconsulta: "hoja",
  hoja_quirurgica: "hoja",
  consentimiento: "hoja",
  material_osteosintesis: "hoja",
  envio_tercer_nivel: "hoja",
  otra_unidad: "hoja",
  // Dudosos: la evidencia puede ser un papel o no; se quedan en la hoja.
  estudio_gabinete: "hoja",
  donadores: "hoja",
  transfundir: "hoja",
  solicitar_ambulancia: "hoja",
  a_cargo_otro_servicio: "hoja",
  anotar_cama: "hoja",
  programar_cirugia: "hoja",
  en_condiciones: "hoja",
  otro: "hoja",
  preguntar_cronicas: "hoja",
  preguntar_alergias: "hoja",
  preguntar_anticoagulante: "hoja",
  preguntar_cirugia: "hoja",
  codigo_cie10: "hoja",
  complemento_diagnostico: "hoja",
};

const SIN_PENDIENTE: Record<FotoSinPendiente, ModoRecorte> = {
  // «Agregar estudio» y las fotos del estudio (ingreso, cierre de la cirugía, «Estudio de imagen»).
  estudio: "marco",
  // Páginas de un documento, hoja de laboratorio y formato del egreso: papel.
  documento: "hoja",
  hoja_laboratorio: "hoja",
  formato_egreso: "hoja",
};

/** Con qué modo abre el recorte de lo que se fotografía. */
export function modoDeRecorte(que: QueSeFotografia): ModoRecorte {
  return (
    (SIN_PENDIENTE as Partial<Record<string, ModoRecorte>>)[que] ??
    (POR_PENDIENTE as Partial<Record<string, ModoRecorte>>)[que] ??
    "hoja"
  );
}
