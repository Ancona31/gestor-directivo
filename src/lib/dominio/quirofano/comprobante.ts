import { fechaDiaMes, mayuscula } from "./dia";

/** El comprobante de cirugía solicitada que se lleva el paciente (1591). Sin número de afiliación. */
export interface ComprobanteDelPaciente {
  paciente: string;
  /** La cirugía como la escribió el médico, con mayúscula inicial. */
  cirugia: string;
  medico: string;
  /** «AAAA-MM-DD», en la hora del hospital. */
  solicitadaEl: string;
  servicio: string;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function comprobanteDeLaBase(d: unknown): ComprobanteDelPaciente | null {
  if (!d || typeof d !== "object") return null;
  const x = d as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const solicitadaEl = texto(x.solicitada_el);
  if (!texto(x.paciente) || !FECHA.test(solicitadaEl)) return null;
  return {
    paciente: texto(x.paciente),
    cirugia: mayuscula(texto(x.cirugia)),
    medico: texto(x.medico),
    solicitadaEl,
    servicio: texto(x.servicio),
  };
}

/** «29 de diciembre de 2026». */
export const fechaDelComprobante = (fecha: string): string =>
  `${fechaDiaMes(fecha)} de ${fecha.slice(0, 4)}`;

export const rutaComprobante = (solicitudId: string): string =>
  `/api/quirofano/pdf?tipo=comprobante&solicitud=${encodeURIComponent(solicitudId)}`;
