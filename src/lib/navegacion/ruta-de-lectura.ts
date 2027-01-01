/** Dónde se lee aparte (ver `fila.ts`). */
export const RUTA_DE_LECTURAS = "/api/lecturas";

/** Contestan un secreto (el token de la sesión para el canal) o anotan algo: solo por POST. */
export const LECTURAS_POR_POST = [
  "canalDelPiso",
  "canalDeQuirofano",
  "canalesDeCambios",
  "latidoDelModo",
  "enviosPorConfirmar",
] as const;

export const vaPorPost = (nombre: string) =>
  (LECTURAS_POR_POST as readonly string[]).includes(nombre);
