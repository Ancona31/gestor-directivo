/**
 * Tipo de hospital (decisión de Ángel, 1 dic; 0205_tipo_hospital.sql). El jefe lo elige en
 * Configuración › Servicio y de él se derivan solos el nivel de atención, el juego de indicadores
 * (CAISN en segundo nivel, CUMAE en tercero) y el umbral de espera de cama en urgencias (12 h en
 * segundo nivel, 8 h en tercero). Espejo de app.nivel_de_tipo_hospital, app.umbral_urgencias_por_tipo
 * y app.tipo_hospital_servicio. Las variantes de UMAE son las que el manual distingue en sus
 * metas (tablas CUMAE 1–4; docs/indicadores/).
 */

export const TIPOS_HOSPITAL = [
  "hgs",
  "hgz",
  "hgr",
  "umae_traumatologia",
  "umae_especialidades",
  "umae_pediatria",
  "umae_cardiologia",
  "umae_otra",
] as const;

export type TipoHospital = (typeof TIPOS_HOSPITAL)[number];
export type NivelAtencion = 2 | 3;
export type JuegoIndicadores = "CAISN" | "CUMAE";

export interface DescripcionTipo {
  /** Sigla o nombre corto ("HGZ", "UMAE"). */
  sigla: string;
  /** Nombre completo. */
  nombre: string;
}

export const TIPO_HOSPITAL: Record<TipoHospital, DescripcionTipo> = {
  hgs: { sigla: "HGS", nombre: "Hospital General de Subzona" },
  hgz: { sigla: "HGZ", nombre: "Hospital General de Zona" },
  hgr: { sigla: "HGR", nombre: "Hospital General Regional" },
  umae_traumatologia: { sigla: "UMAE", nombre: "Traumatología y Ortopedia" },
  umae_especialidades: { sigla: "UMAE", nombre: "Hospital de Especialidades" },
  umae_pediatria: { sigla: "UMAE", nombre: "Hospital de Pediatría" },
  umae_cardiologia: { sigla: "UMAE", nombre: "Hospital de Cardiología" },
  umae_otra: { sigla: "UMAE", nombre: "Otra Unidad Médica de Alta Especialidad" },
};

export const NOMBRE_NIVEL: Record<NivelAtencion, string> = {
  2: "Segundo nivel",
  3: "Tercer nivel",
};

/** Horas de espera de cama en urgencias que fija el tipo (CAISN 01: 12 h; CUMAE 02: 8 h). */
export const UMBRAL_URGENCIAS_POR_NIVEL: Record<NivelAtencion, number> = { 2: 12, 3: 8 };

export function esTipoHospital(x: unknown): x is TipoHospital {
  return typeof x === "string" && (TIPOS_HOSPITAL as readonly string[]).includes(x);
}

export function nivelDeTipo(tipo: TipoHospital): NivelAtencion {
  return tipo.startsWith("umae_") ? 3 : 2;
}

export function juegoDeNivel(nivel: NivelAtencion): JuegoIndicadores {
  return nivel === 3 ? "CUMAE" : "CAISN";
}

/** "HGZ · Hospital General de Zona" / "UMAE · Traumatología y Ortopedia". */
export function textoTipo(tipo: TipoHospital): string {
  const t = TIPO_HOSPITAL[tipo];
  return `${t.sigla} · ${t.nombre}`;
}

/** Lo derivado del tipo de un servicio (app.tipo_hospital_servicio). */
export interface TipoDelServicio {
  tipo: TipoHospital | null;
  nivel: NivelAtencion;
  juego: JuegoIndicadores;
  /** Horas que fija el tipo; null sin tipo elegido (sigue el valor de hoy). */
  umbralUrgenciasHoras: number | null;
}

/** Desde lo que devuelve la base; sin dato, como hoy (segundo nivel, CAISN, sin umbral). */
export function leerTipoDelServicio(entrada: unknown): TipoDelServicio {
  const o = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const tipo = esTipoHospital(o.tipo) ? o.tipo : null;
  const nivel: NivelAtencion = tipo ? nivelDeTipo(tipo) : o.nivel === 3 ? 3 : 2;
  return {
    tipo,
    nivel,
    juego: juegoDeNivel(nivel),
    umbralUrgenciasHoras: tipo ? UMBRAL_URGENCIAS_POR_NIVEL[nivel] : null,
  };
}
