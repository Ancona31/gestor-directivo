/** Une clases condicionales sin dependencias. */
export function clases(...partes: Array<string | false | null | undefined>): string {
  return partes.filter(Boolean).join(" ");
}

/** Tonos semánticos compartidos por Insignia, Aviso, Semaforo, etc. */
export type Tono = "neutro" | "acento" | "verde" | "amarillo" | "naranja" | "rojo" | "gris";
