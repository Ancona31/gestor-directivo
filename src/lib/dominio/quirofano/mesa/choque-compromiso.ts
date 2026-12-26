/** Un compromiso de la junta que otra persona ya cambió (1466): cómo se veía y cómo se dice. Puro. */
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { ESTADO_COMPROMISO } from "./junta";

export type EstadoCompromiso = keyof typeof ESTADO_COMPROMISO;

/** Los datos de un compromiso como los compara la base. */
export interface CompromisoVisto {
  texto?: string;
  para_fecha?: string;
  responsable_servicio_hospital_id?: string | null;
  responsable_personal_id?: string | null;
  programacion_id?: string | null;
  general?: boolean;
}

const enFrase = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export function textosDeRevision(
  c: DatoCambiado,
  mio: EstadoCompromiso,
  visto: EstadoCompromiso,
  descripcion: string,
) {
  const ahora = ESTADO_COMPROMISO[c.ahora as EstadoCompromiso] ?? ESTADO_COMPROMISO.pendiente;
  const tuyo = ESTADO_COMPROMISO[mio];
  return {
    titulo: "Ese compromiso ya se revisó",
    ahora,
    tuyo,
    alAbrir: `Al abrir decía ${enFrase(ESTADO_COMPROMISO[visto])}`,
    textoDejar: `Dejar ${enFrase(ahora)}`,
    textoPoner: `Poner ${enFrase(tuyo)}`,
    descripcion,
  };
}
