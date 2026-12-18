import type { TipoAdjunto } from "./laboratorios";
import type { TipoPendiente } from "./tipos";

/**
 * Con qué modo abre el recorte de una foto (Ángel, 18 dic: «papel con los cuatro puntos como hoy,
 * estudios con marco recto»; y que se ajuste igual en todos lados):
 *  - "hoja": cuatro puntos con la hoja detectada al abrir (documentos en papel).
 *  - "marco": marco recto (estudios de imagen y toda evidencia que no es un documento en papel).
 * Ángel, 18 dic: la evidencia que no es un documento abre en el marco recto («es lo más fácil y
 * rápido»); los cuatro puntos siguen a un toque con «Enderezar hoja».
 * La regla vive solo aquí; cada lugar que toma una foto dice QUÉ fotografía y la usa.
 */
export type ModoRecorte = "marco" | "hoja";

/** Lo que se fotografía fuera de un pendiente: un adjunto, la hoja de laboratorio o un formato. */
export type FotoSinPendiente = TipoAdjunto | "hoja_laboratorio" | "formato_egreso";

/** Lo que se fotografía: el tipo del pendiente (su evidencia) o lo que se adjunta sin pendiente. */
export type QueSeFotografia = TipoPendiente | FotoSinPendiente;

/**
 * Por tipo de pendiente. Hoja: solo los documentos en papel (valoraciones, ECG, laboratorios,
 * formatos impresos). Todo lo demás abre en el marco recto.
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
  // Evidencia que no es un documento: marco recto (Ángel, 18 dic).
  estudio_gabinete: "marco",
  donadores: "marco",
  transfundir: "marco",
  solicitar_ambulancia: "marco",
  a_cargo_otro_servicio: "marco",
  anotar_cama: "marco",
  programar_cirugia: "marco",
  en_condiciones: "marco",
  otro: "marco",
  preguntar_cronicas: "marco",
  preguntar_alergias: "marco",
  preguntar_anticoagulante: "marco",
  preguntar_cirugia: "marco",
  codigo_cie10: "marco",
  complemento_diagnostico: "marco",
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
