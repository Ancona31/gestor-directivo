/**
 * Comprobaciones cruzadas de la cartilla (docs/referencias/cartilla-layout.md). Usan CURP, edad y
 * fecha de nacimiento SOLO para verificar: devuelven "coincide", "no_coincide" o "sin_datos",
 * nunca los datos. Si un dato de comprobación no se leyó completo, no se usa ("sin_datos"):
 * comprobar contra algo mal leído daría falsas alarmas.
 */
import { digitoVerificadorCurp, validarCurp, type Sexo } from "@/lib/dominio/curp";
import { digitoVerificadorNss } from "@/lib/dominio/nss";
import { normalizarCurpLeida } from "./normalizar";
import type { ResultadoComprobacion } from "./tipos";

export interface DatosCurp {
  anio: number;
  sexo: Sexo | null;
  /** Las cuatro primeras letras (iniciales del nombre). */
  iniciales: string;
}

/**
 * CURP leída → lo que sirve para comprobar, solo si es válida con su dígito verificador (después
 * de poner cada posición en su clase de carácter: el verificador confirma esos cambios).
 */
export function datosDeCurp(
  texto: string | null | undefined,
  anioActual = new Date().getUTCFullYear(),
): DatosCurp | null {
  if (!texto || texto.includes("?")) return null;
  const base = normalizarCurpLeida(texto);
  // El diferenciador de siglo (posición 17) puede ser letra o dígito: si es un carácter
  // parecido (O/0, I/1…) se prueban las dos formas y solo vale si exactamente una es posible.
  // Ojo: el verificador NO distingue O de 0 en esa posición (25 × 2 ≡ 0 mod 10); lo que decide
  // es que el año no quede en el futuro. Si ambas son posibles, no se usa la CURP.
  const PARECIDOS: Record<string, string> = {
    O: "0",
    "0": "O",
    I: "1",
    "1": "I",
    S: "5",
    "5": "S",
    B: "8",
    "8": "B",
  };
  const candidatas = [base];
  if (base.length === 18 && PARECIDOS[base[16]]) {
    candidatas.push(base.slice(0, 16) + PARECIDOS[base[16]] + base[17]);
  }
  // Verificador (posición 18) leído como LETRA parecida a un dígito ("S" por 8 o 5, "B" por 8):
  // se acepta el dígito que calcula el algoritmo solo si es uno de los que esa letra puede ser.
  // Así el verificador ya no confirma los otros 17 caracteres, pero la CURP solo se usa para
  // comprobar (un error en año o sexo daría "no coincide", que deja el campo dudoso).
  const leida = texto.replace(/[\s\-.]/g, "").toUpperCase();
  const PUEDE_SER: Record<string, string> = {
    S: "58",
    B: "8",
    O: "0",
    Q: "0",
    D: "0",
    I: "1",
    L: "1",
    Z: "2",
    G: "69",
    T: "7",
  };
  if (leida.length === 18 && PUEDE_SER[leida[17]]) {
    for (const c of [...candidatas]) {
      try {
        const calculado = String(digitoVerificadorCurp(c.slice(0, 17)));
        if (PUEDE_SER[leida[17]].includes(calculado)) candidatas.push(c.slice(0, 17) + calculado);
      } catch {
        // carácter fuera del alfabeto de la CURP: no hay candidata
      }
    }
  }
  const validas = candidatas
    .map((c) => validarCurp(c))
    .filter((r) => r.valida && Number(r.fechaNacimiento.slice(0, 4)) <= anioActual);
  if (validas.length !== 1) return null;
  const r = validas[0];
  if (!r.valida) return null;
  return {
    anio: Number(r.fechaNacimiento.slice(0, 4)),
    sexo: r.sexo,
    iniciales: r.curp.slice(0, 4),
  };
}

/** Luhn de los 10 dígitos contra el verificador leído. */
export function comprobarVerificadorNss(diez: string, verificador: string): ResultadoComprobacion {
  if (!/^\d{10}$/.test(diez) || !/^\d$/.test(verificador)) return "sin_datos";
  return digitoVerificadorNss(diez) === Number(verificador) ? "coincide" : "no_coincide";
}

/** Año del agregado contra el de la CURP. */
export function comprobarAnioConCurp(
  anioAgregado: number | null,
  curp: DatosCurp | null,
): ResultadoComprobacion {
  if (anioAgregado === null || !curp) return "sin_datos";
  return anioAgregado === curp.anio ? "coincide" : "no_coincide";
}

/**
 * Casilla AÑO de la fecha de nacimiento: 4 dígitos (o 2, que se comparan con los dos últimos
 * del agregado). Día y mes no entran: el agregado no los trae.
 */
export function comprobarAnioConFecha(
  anioAgregado: number | null,
  casillaAnio: string | null | undefined,
): ResultadoComprobacion {
  const t = (casillaAnio ?? "").replace(/\s/g, "");
  if (anioAgregado === null) return "sin_datos";
  if (/^\d{4}$/.test(t)) return Number(t) === anioAgregado ? "coincide" : "no_coincide";
  if (/^\d{2}$/.test(t)) return Number(t) === anioAgregado % 100 ? "coincide" : "no_coincide";
  return "sin_datos";
}

/** Sexo del agregado (M/F) contra el de la CURP (H→M, M→F; X no se compara). */
export function comprobarSexoConCurp(
  sexoAgregado: Sexo | null,
  curp: DatosCurp | null,
): ResultadoComprobacion {
  if (!sexoAgregado || !curp || !curp.sexo) return "sin_datos";
  return sexoAgregado === curp.sexo ? "coincide" : "no_coincide";
}

/**
 * Edad impresa ("021") contra el año de nacimiento. La edad es la que tenía al imprimirse la
 * cartilla, que puede ser vieja: solo es incoherente si supera la edad posible hoy (+1 porque
 * no se conoce el día de nacimiento) o si pasa de 120.
 */
export function comprobarEdadConAnio(
  edadImpresa: string | null | undefined,
  anioNacimiento: number | null,
  anioActual: number,
): ResultadoComprobacion {
  const t = (edadImpresa ?? "").replace(/\s/g, "");
  if (anioNacimiento === null || !/^\d{1,3}$/.test(t)) return "sin_datos";
  const edad = Number(t);
  const maxima = anioActual - anioNacimiento + 1;
  return edad <= maxima && edad <= 120 ? "coincide" : "no_coincide";
}

/** Partículas que la CURP se salta en apellidos y nombres compuestos (instructivo RENAPO). */
const PARTICULAS_CURP = new Set(
  "DA DAS DE DEL DER DI DIE DD EL LA LOS LAS LE LES MAC MC VAN VON Y".split(" "),
);
/** Nombres que se saltan si hay otro después (José Luis → L; María Elena → E). */
const NOMBRES_COMUNES = new Set(["JOSE", "J", "MARIA", "MA", "M"]);

/** Mayúsculas sin acentos; Ñ → X y Ü → U, como en la CURP. */
function paraCurp(texto: string): string {
  return texto
    .toUpperCase()
    .replace(/Ñ/g, "X")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z?\s]/g, " ");
}

function palabrasCurp(texto: string): string[] {
  return paraCurp(texto)
    .split(/\s+/)
    .filter((p) => p !== "" && !PARTICULAS_CURP.has(p));
}

/**
 * Iniciales del nombre contra las cuatro primeras letras de la CURP: 1.ª del primer apellido,
 * su primera vocal interna, 1.ª del segundo apellido (X si no hay) y 1.ª del nombre de pila.
 * Es una comprobación tolerante: acepta X en la 2.ª posición (palabras altisonantes que RENAPO
 * sustituye) y, como el renglón de apellidos no dice dónde termina el primero, acepta como
 * segundo apellido cualquier palabra después de la primera.
 */
export function comprobarNombreConCurp(
  apellidos: string,
  nombres: string,
  curp: DatosCurp | null,
): ResultadoComprobacion {
  if (!curp) return "sin_datos";
  const ap = palabrasCurp(apellidos);
  const no = palabrasCurp(nombres);
  if (ap.length === 0 || no.length === 0) return "sin_datos";
  const [i0, i1, i2, i3] = curp.iniciales;

  const paterno = ap[0];
  const nombrePila = no.length > 1 && NOMBRES_COMUNES.has(no[0]) ? no[1] : no[0];
  if (paterno.includes("?") || nombrePila[0] === "?") return "sin_datos";

  const vocal = [...paterno.slice(1)].find((c) => "AEIOU".includes(c)) ?? "X";
  const segundos = ap.slice(1).map((p) => p[0]);
  const ok =
    paterno[0] === i0 &&
    (vocal === i1 || i1 === "X") &&
    (segundos.length === 0 ? i2 === "X" : segundos.includes(i2) || segundos.includes("?")) &&
    nombrePila[0] === i3;
  return ok ? "coincide" : "no_coincide";
}
