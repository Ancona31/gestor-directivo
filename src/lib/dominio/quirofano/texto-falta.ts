/**
 * Lo que le falta a una cirugía, en texto. Viene mezclado: lo de Piso ya redactado («Falta elegir el
 * material»), los requisitos por su nombre («Laboratorios») y cosas que no son un faltante («Laboratorios
 * alterados en Piso»). Aquí se dice «Falta» una sola vez y lo que no es un faltante va aparte, tal cual.
 * Su gemela en la base es `app.mesa_texto_falta` (1379). Puro.
 */
const PREFIJO = /^(?:le\s+)?(faltan?)\s+(?=\S)/i;
const ARTICULO = /^(?:el|la|los|las)\s+(?=\S)/i;
/** Los requisitos que llegan solo por su nombre o sus siglas: son lo que falta. */
const REQUISITOS: ReadonlySet<string> = new Set([
  "Valoración preoperatoria",
  "Valoración de anestesia",
  "Laboratorios",
  "VPO",
  "VPA",
]);

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Las siglas se quedan como están. */
const minuscula = (t: string) => (/^.\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/**
 * - `frase`: «Falta valoración preoperatoria, elegir el material. Laboratorios alterados en Piso»
 * - `sigue`: lo mismo a media oración: «falta …»
 * - `lista`: «Falta: Valoración preoperatoria, Elegir el material. Laboratorios alterados en Piso»
 */
export type FormaDeFalta = "frase" | "sigue" | "lista";

/** Sin punto final. `siVacio`: lo que falta cuando no se sabe qué («completar el protocolo»). */
export function textoDeFalta(
  falta: readonly string[],
  forma: FormaDeFalta = "frase",
  siVacio = "completar el protocolo",
): string {
  const textos = falta.map((t) => t.trim().replace(/\.+$/, "")).filter(Boolean);
  const faltantes = textos.filter((t) => PREFIJO.test(t) || REQUISITOS.has(t));
  const aparte = textos.filter((t) => !faltantes.includes(t));
  if (!textos.length) faltantes.push(siVacio);
  if (!faltantes.length) return aparte.join(". ");

  const verbo = (PREFIJO.exec(faltantes[0])?.[1] ?? "falta").toLowerCase();
  const inicio = { frase: `${mayuscula(verbo)} `, sigue: `${verbo} `, lista: "Falta: " }[forma];
  const cosas = faltantes.map((t) => {
    // De lo de Piso solo se quita «Falta»: lo demás se respeta («TSH», «VPA» y los nombres no se bajan).
    const cosa = t.replace(PREFIJO, "");
    if (forma === "lista") return mayuscula(cosa.replace(ARTICULO, ""));
    return REQUISITOS.has(cosa) ? minuscula(cosa) : cosa;
  });
  return [inicio + cosas.join(", "), ...aparte].join(". ");
}

/** El aviso que arma la base con lo mismo: quien ya lo dice por su cuenta no lo repite. */
export const esAvisoDeFalta = (aviso: string): boolean => aviso.startsWith("Ya no está lista");
