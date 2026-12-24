/**
 * La clave del envío que todavía no se sabe si quedó, para poder preguntarlo si se recarga la
 * página. Es un identificador al azar: del paciente no se guarda nada en el aparato. Vive lo que la
 * pestaña o la app abierta (sessionStorage); sin almacenamiento, el formulario funciona igual.
 */
const LLAVE = "gd:externa:envio";

export function recordarEnvio(clave: string) {
  try {
    window.sessionStorage.setItem(LLAVE, clave);
  } catch {
    // Lleno o bloqueado: solo se pierde el aviso al recargar.
  }
}

export function envioRecordado(): string | null {
  try {
    return window.sessionStorage.getItem(LLAVE);
  } catch {
    return null;
  }
}

/** Ya se supo qué pasó con ese envío (si entretanto hay otro, se queda). */
export function olvidarEnvio(clave: string) {
  try {
    if (window.sessionStorage.getItem(LLAVE) === clave) window.sessionStorage.removeItem(LLAVE);
  } catch {
    // Nada que olvidar.
  }
}
