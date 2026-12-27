/** Quien mira, para las barras. */
export interface PersonaMarco {
  /** Id interno: con él se recuerda qué módulos dejó cerrados en este aparato. */
  id: string;
  nombre: string;
  /** "Jefe de servicio", "Residente", "Médico de base". */
  rol: string;
  esJefe: boolean;
  /** Dispositivo propio: el renglón de la persona abre "Mi acceso". */
  miAcceso: boolean;
  /** La computadora del piso: lleva «Terminar». */
  compartida?: boolean;
  /** Tipo de personal (el modo pendientes es solo de residentes). */
  tipo?: "jefe" | "medico_base" | "residente" | null;
  /** Su foto de perfil (URL firmada de vida corta, 0809); sin ella, iniciales. */
  foto?: string | null;
}
