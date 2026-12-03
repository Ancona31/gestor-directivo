/**
 * Clave Única de Registro de Población (CURP): 18 caracteres.
 *  1–4  iniciales (letra, vocal o X, dos letras)
 *  5–10 fecha de nacimiento AAMMDD
 *  11   sexo: H (hombre), M (mujer), X (no binario, desde 2023)
 *  12–13 entidad de nacimiento (NE = nacido en el extranjero)
 *  14–16 consonantes internas
 *  17   diferenciador de siglo: dígito = 1900–1999, letra = 2000 en adelante
 *  18   dígito verificador
 */

/** Sexo según las columnas del proyecto: 'M' masculino, 'F' femenino. */
export type Sexo = "M" | "F";

export type MotivoCurpInvalida =
  "vacia" | "longitud" | "formato" | "entidad" | "fecha" | "verificador";

export type ResultadoCurp =
  | {
      valida: true;
      curp: string;
      /** AAAA-MM-DD */
      fechaNacimiento: string;
      /** null cuando el carácter 11 es X (no binario). */
      sexo: Sexo | null;
      entidad: string;
    }
  | { valida: false; motivo: MotivoCurpInvalida; mensaje: string };

const MENSAJES: Record<MotivoCurpInvalida, string> = {
  vacia: "La CURP está vacía.",
  longitud: "La CURP debe tener 18 caracteres.",
  formato: "La CURP no tiene la estructura esperada.",
  entidad: "La clave de entidad de la CURP no existe.",
  fecha: "La fecha de nacimiento de la CURP no existe.",
  verificador: "El dígito verificador de la CURP no coincide.",
};

const ENTIDADES = new Set(
  (
    "AS BC BS CC CL CM CS CH DF DG GT GR HG JC MC MN MS NT NL OC PL QT QR SP SL " +
    "SR TC TS TL VZ YN ZS NE"
  ).split(" "),
);

const ESTRUCTURA =
  /^[A-Z][AEIOUX][A-Z]{2}(\d{2})(\d{2})(\d{2})([HMX])([A-Z]{2})[B-DF-HJ-NP-TV-Z]{3}([0-9A-Z])(\d)$/;

const ALFABETO = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

/**
 * Dígito verificador según el algoritmo publicado por RENAPO: cada uno de los
 * 17 primeros caracteres vale su posición en ALFABETO y se multiplica por
 * (18 − i); el verificador es (10 − suma mod 10) mod 10.
 */
export function digitoVerificadorCurp(diecisiete: string): number {
  let suma = 0;
  for (let i = 0; i < 17; i++) {
    const valor = ALFABETO.indexOf(diecisiete[i]);
    if (valor < 0) throw new Error(`Carácter inválido en CURP: ${diecisiete[i]}`);
    suma += valor * (18 - i);
  }
  return (10 - (suma % 10)) % 10;
}

/** Mayúsculas y sin espacios. No valida. */
export function normalizarCurp(entrada: string): string {
  return entrada.replace(/\s/g, "").toUpperCase();
}

function invalida(motivo: MotivoCurpInvalida): ResultadoCurp {
  return { valida: false, motivo, mensaje: MENSAJES[motivo] };
}

export interface OpcionesCurp {
  /** Comprobar el dígito verificador (por omisión, sí). */
  verificarDigito?: boolean;
}

/** Valida una CURP y extrae fecha de nacimiento, sexo y entidad. */
export function validarCurp(entrada: string, opciones: OpcionesCurp = {}): ResultadoCurp {
  const curp = normalizarCurp(entrada);
  if (curp === "") return invalida("vacia");
  if (curp.length !== 18) return invalida("longitud");
  const m = ESTRUCTURA.exec(curp);
  if (!m) return invalida("formato");
  const [, aa, mm, dd, sexo, entidad, diferenciador, verificador] = m;
  if (!ENTIDADES.has(entidad)) return invalida("entidad");

  const siglo = /\d/.test(diferenciador) ? 1900 : 2000;
  const anio = siglo + Number(aa);
  const mes = Number(mm);
  const dia = Number(dd);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    return invalida("fecha");
  }

  if (
    opciones.verificarDigito !== false &&
    digitoVerificadorCurp(curp.slice(0, 17)) !== Number(verificador)
  ) {
    return invalida("verificador");
  }

  return {
    valida: true,
    curp,
    fechaNacimiento: fecha.toISOString().slice(0, 10),
    sexo: sexo === "H" ? "M" : sexo === "M" ? "F" : null,
    entidad,
  };
}
