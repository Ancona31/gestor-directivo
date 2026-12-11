/**
 * PIN personal de 6 números (Acceso, 0802; docs/especificacion/acceso.md §4). Reglas puras: el
 * largo y los PIN obvios. Lo que decide de verdad (hash, intentos, pausas, apagado) está en la
 * base, que solo recibe el prehash (src/lib/servidor/privilegiado/pimienta.ts): un PIN obvio solo
 * se puede frenar aquí. El PIN de la cuenta del jefe (4 o 6) es otro (src/lib/acceso/pin-jefe.ts).
 */

export const LARGO_PIN = 6;

/** Textos de la maqueta (docs/especificacion/origen/maquetas/acceso.html). */
export const MENSAJE_PIN_OBVIO = "Ese PIN es fácil de adivinar. Prueba con otro.";
export const MENSAJE_PIN_LARGO = "El PIN son 6 números.";
export const MENSAJE_PIN_NO_COINCIDE = "Los dos PIN no coinciden. Empieza otra vez.";

export function esPinValido(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

/** PIN de 4 de antes (transición): solo sirve en la computadora del piso y en tu teléfono. */
export function esPinAnterior(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/** Los más comunes que no caen en ninguna de las reglas de abajo. */
const COMUNES = new Set([
  "102030",
  "010203",
  "121314",
  "123321",
  "321123",
  "112358",
  "314159",
  "271828",
  "696969",
  "420420",
  "520520",
  "520131",
  "131420",
  "123654",
  "456789",
  "987654",
  "000007",
  "007007",
  "100200",
  "111000",
  "000111",
  "999000",
  "123000",
  "123987",
  "246802",
  "135791",
  "975310",
]);

/** Renglones, columnas y diagonales del teclado numérico, y al revés («147», «951»…). */
const LINEAS_TECLADO = new Set(
  ["123", "456", "789", "147", "258", "369", "159", "357"].flatMap((l) => [
    l,
    [...l].reverse().join(""),
  ]),
);

/** Dos líneas del teclado seguidas (147258, 159753, 789456) o la columna central «2580». */
function esLineaDeTeclado(pin: string): boolean {
  if (LINEAS_TECLADO.has(pin.slice(0, 3)) && LINEAS_TECLADO.has(pin.slice(3))) return true;
  return pin.startsWith("2580") || pin.startsWith("0852");
}

/** Días de cada mes (febrero con 29: una fecha de cumpleaños puede caer ahí). */
const DIAS_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function diaMesPlausible(dia: number, mes: number): boolean {
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= DIAS_MES[mes - 1];
}

/** DDMMAA, AAMMDD, MMDDAA y las fechas con año completo que caben en 6 (DMAAAA, MMAAAA). */
function esFecha(pin: string): boolean {
  const n = (i: number, largo: number) => Number(pin.slice(i, i + largo));
  if (diaMesPlausible(n(0, 2), n(2, 2))) return true; // DDMMAA (15 05 90)
  if (diaMesPlausible(n(4, 2), n(2, 2))) return true; // AAMMDD (90 05 15)
  if (diaMesPlausible(n(2, 2), n(0, 2))) return true; // MMDDAA (05 15 90)
  const anio = n(2, 4);
  if (anio >= 1900 && anio <= 2099) {
    if (diaMesPlausible(n(0, 1), n(1, 1))) return true; // DMAAAA (1 5 1990)
    if (n(0, 2) >= 1 && n(0, 2) <= 12) return true; // MMAAAA (05 1990)
  }
  return false;
}

/** ¿Es un PIN fácil de adivinar? Solo para PIN de 6 números; cualquier otro, false. */
export function pinObvio(pin: string): boolean {
  if (!esPinValido(pin)) return false;
  const d = [...pin].map(Number);

  // Todos iguales (000000 … 999999).
  if (d.every((x) => x === d[0])) return true;

  // Secuencias de uno en uno, hacia arriba o hacia abajo, aunque den la vuelta (890123, 210987).
  const pasos = d.slice(1).map((x, i) => (x - d[i] + 10) % 10);
  if (pasos.every((p) => p === 1) || pasos.every((p) => p === 9)) return true;

  // Pares o tríos repetidos (121212, 123123) y pares seguidos (112233).
  if (pin.slice(0, 2).repeat(3) === pin || pin.slice(0, 3).repeat(2) === pin) return true;
  if (d[0] === d[1] && d[2] === d[3] && d[4] === d[5]) return true;
  // Tres y tres (111222).
  if (d[0] === d[1] && d[1] === d[2] && d[3] === d[4] && d[4] === d[5]) return true;

  if (esLineaDeTeclado(pin)) return true;
  if (esFecha(pin)) return true;
  return COMUNES.has(pin);
}

/** Texto del problema de un PIN nuevo, o null si sirve. */
export function problemaPinNuevo(pin: string): string | null {
  if (!esPinValido(pin)) return MENSAJE_PIN_LARGO;
  if (pinObvio(pin)) return MENSAJE_PIN_OBVIO;
  return null;
}
