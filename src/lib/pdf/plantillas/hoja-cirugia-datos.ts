import type { Membrete } from "../membrete";

/**
 * Contrato de datos de la hoja de programación quirúrgica (una por cirugía,
 * plan 5.4 y 5.9). Lo llena la programación vigente de la cirugía.
 * Fechas de calendario en AAAA-MM-DD (Mérida); horas en "HH:MM".
 */
export interface DatosHojaCirugia {
  membrete: Membrete;
  /**
   * Folio de la cirugía: va impreso y en el código de barras Code 128 que lee
   * enfermería en quirófano. Solo ASCII imprimible (p. ej. "CX-2026-000123").
   */
  folio: string;
  /** URL del formulario de cierre (con su token); la abre el QR. Deja de servir al cerrar la cirugía. */
  urlCierre: string;
  paciente: {
    nombre: string;
    /** NSS: 10 dígitos, u 11 con el verificador. */
    nss: string | null;
    /** Agregado médico, dato aparte del NSS ("1M1990OR"). */
    agregado: string | null;
    edad: number | null;
    sexo: "M" | "F" | null;
    cama: string | null;
  };
  diagnostico: { texto: string; cie10: string | null };
  cirugiaPlaneada: string;
  /** AAAA-MM-DD de la cirugía. */
  fecha: string;
  turno: "matutino" | "vespertino" | "nocturno";
  /** Horario asignado: inicio "HH:MM" y, si se conoce, fin estimado. */
  horario: { inicio: string; fin: string | null };
  /** Duración estimada en minutos (de fábrica: menor 60, mayor 150, alta 360). */
  duracionMin: number | null;
  quirofano: string;
  /** Médico que opera: nombre completo y matrícula. */
  cirujano: { nombre: string; matricula: string };
  /** Ayudantes, si ya se conocen. */
  ayudantes: { nombre: string; matricula: string | null }[];
  /** Material de osteosíntesis solicitado. */
  material: { nombre: string; clave: string | null; cantidad: number | null }[];
  alergias: string[];
  sinAlergiasConocidas: boolean;
  /** null si no está anticoagulado; texto con fármaco e indicación si sí. */
  anticoagulante: string | null;
  /** Notas breves para quirófano (lateralidad, posición, equipo especial). */
  notas: string | null;
  leyenda?: string | null;
  generadoEn?: Date;
}
