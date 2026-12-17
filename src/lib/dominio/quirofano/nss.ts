/**
 * El NSS en los formularios de Quirófano (regla única, Ángel 17-dic): 10 dígitos obligatorios; el
 * undécimo, el dígito verificador, es OPCIONAL y, si se escribe, se comprueba.
 *
 * La regla vive en `lib/dominio/nss.ts` (`validarNssCaptura` y compañía), compartida con el
 * ingreso de Piso; aquí se reexporta con los nombres de siempre de Quirófano.
 */
export {
  MENSAJE_VERIFICADOR_NSS,
  NSS_CON_VERIFICADOR,
  NSS_DIGITOS,
  limpiarNssCaptura,
  nssParaGuardar,
  validarNssCaptura as validarNssQuirofano,
  pistaNssCaptura as pistaNssQuirofano,
  type MotivoNssCaptura as MotivoNssQuirofano,
  type ResultadoNssCaptura as ResultadoNssQuirofano,
  type TonoPistaNss,
} from "../nss";
