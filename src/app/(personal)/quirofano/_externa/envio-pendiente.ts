import { casilla } from "@/lib/navegacion/pestana";

/**
 * La clave del envío que todavía no se sabe si quedó, para poder preguntarlo si se recarga la
 * página. Es un identificador al azar: del paciente no se guarda nada en el aparato. Vive lo que la
 * pestaña o la app abierta (sessionStorage); sin almacenamiento, el formulario funciona igual.
 */
const CASILLA = casilla("gd:externa:envio");

export function recordarEnvio(clave: string) {
  // Lleno o bloqueado: solo se pierde el aviso al recargar.
  CASILLA.poner(clave);
}

export function envioRecordado(): string | null {
  return CASILLA.leer();
}

/** Ya se supo qué pasó con ese envío (si entretanto hay otro, se queda). */
export function olvidarEnvio(clave: string) {
  if (CASILLA.leer() === clave) CASILLA.quitar();
}
