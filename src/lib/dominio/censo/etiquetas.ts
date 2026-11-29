/** Textos de interfaz de los enumerados del censo (una sola fuente para pantallas e impreso). */
import type {
  EstadoEstancia,
  ResultadoValoracion,
  SalidaOperado,
  TipoEgreso,
  TipoPendiente,
  ViaIngreso,
} from "./tipos";

export const ETIQUETA_ESTADO: Record<EstadoEstancia, string> = {
  recien_ingresado: "Recién ingresado",
  listo_para_programar: "Listo para programar",
  programado: "Programado",
  en_evolucion: "En evolución",
  prealta: "Prealta",
  listo_para_alta: "Listo para alta",
  alta_demorada: "Alta demorada",
};

export const ETIQUETA_PENDIENTE: Record<TipoPendiente, string> = {
  labs_prequirurgicos: "Pedir laboratorios prequirúrgicos",
  labs_tomados: "¿Ya se tomaron los laboratorios?",
  ecg: "Electrocardiograma",
  rx_torax: "Tele de tórax",
  vpo: "Valoración preoperatoria (VPO)",
  vpa: "Valoración preanestésica (VPA)",
  tomar_tsh: "Tomar TSH",
  hb_posquirurgica: "Hb posquirúrgica",
  rx_control: "Radiografía de control",
  actualizar_labs: "Actualizar laboratorios",
  donadores: "Donadores de sangre",
  transfundir: "Transfundir",
  curacion: "Curación",
  envio_tercer_nivel: "Envío a tercer nivel",
  a_cargo_otro_servicio: "A cargo de otro servicio",
  otro: "Otro",
};

/** Pendientes manuales rápidos que ofrece la burbuja (§7), en orden. */
export const PENDIENTES_RAPIDOS: readonly TipoPendiente[] = [
  "rx_control",
  "actualizar_labs",
  "donadores",
  "transfundir",
  "curacion",
  "hb_posquirurgica",
  "envio_tercer_nivel",
  "otro",
];

/** Pendientes que, al resolverse, abren "¿ya se tomaron?" (igual que app.fn_resolver_pendiente). */
export const PENDIENTES_QUE_ENCADENAN: readonly TipoPendiente[] = [
  "labs_prequirurgicos",
  "actualizar_labs",
  "hb_posquirurgica",
  "tomar_tsh",
];

export const ETIQUETA_VIA: Record<ViaIngreso, string> = {
  posquirurgico: "Posquirúrgico",
  urgencias: "Urgencias",
  otro_servicio: "De otro servicio",
  consulta_externa: "Consulta externa",
};

export const ETIQUETA_EGRESO: Record<TipoEgreso, string> = {
  alta: "Alta",
  defuncion: "Defunción",
  traslado: "Traslado a otra unidad",
  alta_voluntaria: "Alta voluntaria",
};

export const ETIQUETA_SALIDA: Record<SalidaOperado, string> = {
  alta: "Alta",
  prealta: "Prealta (24 h)",
  en_evolucion: "En evolución",
};

export const ETIQUETA_RESULTADO_VALORACION: Record<ResultadoValoracion, string> = {
  apto: "Apto",
  no_apto: "No apto",
  condicionada: "Condicionada",
};

/** Texto de un pendiente abierto: el suyo si es libre o lleva motivo, si no el del tipo. */
export function textoPendiente(p: { tipo: TipoPendiente; descripcion: string | null }): string {
  if ((p.tipo === "otro" || p.tipo === "a_cargo_otro_servicio") && p.descripcion) {
    return p.tipo === "otro" ? p.descripcion : `A cargo de otro servicio: ${p.descripcion}`;
  }
  return ETIQUETA_PENDIENTE[p.tipo];
}
