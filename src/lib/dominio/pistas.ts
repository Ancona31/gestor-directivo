/**
 * Nombres de pista (`hint`) que manda la base y que leen a la vez la pieza común de errores
 * (src/lib/datos/errores.ts, que los vuelve a exportar) y el dominio del censo
 * (src/lib/dominio/censo/ya-hecho.ts). Viven en este archivo neutro y puro para que la pieza común
 * no importe del dominio del censo ni el dominio importe de la capa de datos.
 *
 * Candado contra el doble trabajo (0591): otra persona ya cerró el pendiente, o ya cumplió su
 * primer tiempo.
 */
export const PISTA_YA_CERRADO = "ya_cerrado";
export const PISTA_YA_AVANZADO = "ya_avanzado";

/** En el equipo ya está otra persona que la de la pantalla que guarda: no se guardó (1532). */
export const PISTA_OTRA_PERSONA = "otra_persona";
