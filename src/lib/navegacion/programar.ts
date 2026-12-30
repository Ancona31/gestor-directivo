/** Direcciones de Quirófano con el paciente ya puesto (contrato con Quirófano; 1509). */
import { RUTA_QUIROFANO, RUTA_URGENCIA } from "./bloques";

/** «Mi servicio» con el paciente tomado, para darle día y sala. */
export const rutaProgramar = (estanciaId: string) => `${RUTA_QUIROFANO}?programar=${estanciaId}`;

/** «Solicitar urgencia» con el paciente ya elegido. */
export const rutaUrgenciaDe = (estanciaId: string) => `${RUTA_URGENCIA}?paciente=${estanciaId}`;
