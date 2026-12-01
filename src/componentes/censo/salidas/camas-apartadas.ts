/**
 * Una cama apartada por una salida de la unidad (0180), como la ven los selectores de cama del
 * ingreso y del cambio de cama. Puro: lo usan la página (servidor) y el componente (cliente).
 */
import type { MotivoSalidaUnidad } from "@/lib/dominio/censo";

export interface CamaApartada {
  cama: string;
  /** Estancia de quien está fuera (la de su cama). */
  estanciaId: string;
  nombre: string;
  salioEn: string;
  destino: string;
  motivo: MotivoSalidaUnidad;
  motivoTexto: string | null;
}

/** Del censo (filas) o de datos_para_ingreso (`camas_apartadas`). */
export function camaApartadaDe(x: {
  cama: string;
  estancia_id: string;
  nombre: string;
  salio_en: string;
  destino: string;
  motivo: MotivoSalidaUnidad;
  motivo_texto: string | null;
}): CamaApartada {
  return {
    cama: x.cama,
    estanciaId: x.estancia_id,
    nombre: x.nombre,
    salioEn: x.salio_en,
    destino: x.destino,
    motivo: x.motivo,
    motivoTexto: x.motivo_texto,
  };
}
