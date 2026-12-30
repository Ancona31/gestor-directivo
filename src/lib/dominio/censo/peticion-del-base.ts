/**
 * «Por petición del médico de base» (docs/especificacion/origen/estado-en-la-tarjeta.md): razón de seguir «En evolución» que obliga a escribir por qué. Es la misma
 * del cierre de Quirófano: el nombre y la frase que se guarda salen de ahí, para que en los dos lados quede igual. Puro.
 */
import { motivoDeSalida, RAZONES_EVOLUCION } from "../quirofano/cierre";

export const PETICION_DEL_BASE = RAZONES_EVOLUCION.find((r) => r.clave === "peticion_base")!.texto;

/** Las letras que caben: las que conserva la frase del cierre (lo comprueba la prueba). */
export const TOPE_RAZON_DEL_BASE = 250;

/** La frase completa, con su razón; null mientras no se escriba. */
export const motivoDelBase = (razon: string | null | undefined): string | null =>
  razon?.trim()
    ? motivoDeSalida({ sale: "en_evolucion", razon: "peticion_base", razonTexto: razon })
    : null;
