import { fechaMerida } from "./fechas";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function partes(fecha: string): [number, number, number] {
  const m = ISO.exec(fecha);
  if (!m) throw new Error(`Fecha inválida (se esperaba AAAA-MM-DD): ${fecha}`);
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  if (d.getUTCFullYear() !== anio || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    throw new Error(`Fecha inexistente: ${fecha}`);
  }
  return [anio, mes, dia];
}

/**
 * Edad en años cumplidos a una fecha dada (por omisión, ahora), tomando la
 * fecha de calendario de Mérida. `referencia` puede ser un instante o una
 * fecha AAAA-MM-DD. Quien nació un 29 de febrero cumple, en años no
 * bisiestos, el 1 de marzo.
 */
export function edadEnAnios(
  fechaNacimiento: string,
  referencia: Date | string = new Date(),
): number {
  const [an, mn, dn] = partes(fechaNacimiento);
  const [ar, mr, dr] = partes(
    typeof referencia === "string" ? referencia : fechaMerida(referencia),
  );
  let edad = ar - an;
  if (mr < mn || (mr === mn && dr < dn)) edad -= 1;
  if (edad < 0) throw new Error("La fecha de nacimiento es posterior a la referencia.");
  return edad;
}
