/**
 * El NSS en los formularios de Quirófano (regla única, Ángel 17-dic): 10 dígitos obligatorios; el
 * undécimo, el dígito verificador, es OPCIONAL y, si se escribe, se comprueba.
 *
 *   - 10 dígitos → válido.
 *   - 11 dígitos → se comprueba el verificador contra los otros diez con el algoritmo de siempre
 *     (`validarNss` de `lib/dominio/nss.ts`, el mismo de Piso y de `app.nss_canonico`); si no
 *     cuadra, no se deja guardar («El dígito verificador no coincide; revisa el número»); si
 *     cuadra, se acepta y se guardan solo los 10.
 *   - Menos de 10, más de 11, o algo que no sea número (espacios, guiones y puntos pegados no
 *     cuentan) → inválido.
 *
 * La forma que se guarda es siempre la de 10 (`nssParaGuardar`), en el cliente y otra vez en el
 * servidor antes de llamar a la base: las funciones SQL reciben siempre 10.
 */
import { normalizarNss, validarNss } from "../nss";

/** Los dígitos obligatorios. */
export const NSS_DIGITOS = 10;
/** Con el dígito verificador (opcional). */
export const NSS_CON_VERIFICADOR = 11;

export const MENSAJE_VERIFICADOR_NSS = "El dígito verificador no coincide; revisa el número.";

export type MotivoNssQuirofano = "vacio" | "caracteres" | "corto" | "largo" | "verificador";

export type ResultadoNssQuirofano =
  | {
      valido: true;
      /** Los 10 dígitos que se guardan. */
      nss: string;
      /** Si se escribió también el verificador (y cuadró). */
      conVerificador: boolean;
    }
  | { valido: false; motivo: MotivoNssQuirofano; mensaje: string };

const MENSAJES: Record<MotivoNssQuirofano, string> = {
  vacio: "Falta el NSS.",
  caracteres: "El NSS solo lleva números.",
  corto: "El NSS lleva 10 dígitos.",
  largo: "El NSS lleva 10 dígitos (11 con el verificador).",
  verificador: MENSAJE_VERIFICADOR_NSS,
};

const invalido = (motivo: MotivoNssQuirofano): ResultadoNssQuirofano => ({
  valido: false,
  motivo,
  mensaje: MENSAJES[motivo],
});

/** La regla de arriba. */
export function validarNssQuirofano(entrada: string | null | undefined): ResultadoNssQuirofano {
  const limpio = normalizarNss(String(entrada ?? ""));
  if (limpio === "") return invalido("vacio");
  if (!/^\d+$/.test(limpio)) return invalido("caracteres");
  if (limpio.length < NSS_DIGITOS) return invalido("corto");
  if (limpio.length > NSS_CON_VERIFICADOR) return invalido("largo");
  const r = validarNss(limpio);
  if (!r.valido) return invalido("verificador");
  return { valido: true, nss: r.nss, conVerificador: r.conVerificador };
}

/** Los 10 dígitos que se guardan, o null si el NSS no es válido. */
export function nssParaGuardar(entrada: string | null | undefined): string | null {
  const r = validarNssQuirofano(entrada);
  return r.valido ? r.nss : null;
}

/** Lo que se deja escribir en el campo: solo dígitos, a lo más 11. */
export const limpiarNssCaptura = (s: string) => s.replace(/\D/g, "").slice(0, NSS_CON_VERIFICADOR);

export type TonoPistaNss = "ok" | "error" | null;

/**
 * El contador bajo el campo: «4 de 10 dígitos» → «NSS completo»; con el undécimo, «Verificador
 * correcto» o, si no cuadra, el aviso en rojo.
 */
export function pistaNssQuirofano(entrada: string): { tono: TonoPistaNss; texto: string | null } {
  const limpio = normalizarNss(entrada ?? "");
  if (!limpio) return { tono: null, texto: null };
  const r = validarNssQuirofano(limpio);
  if (r.valido)
    return { tono: "ok", texto: r.conVerificador ? "Verificador correcto" : "NSS completo" };
  if (r.motivo === "corto") return { tono: null, texto: `${limpio.length} de 10 dígitos` };
  return { tono: "error", texto: r.mensaje };
}
