/**
 * Códigos de un solo uso (Acceso, 0805 y 0816; docs/especificacion/acceso.md §3 y §4.5; maqueta
 * docs/especificacion/origen/maquetas/acceso-telegram.html). Reglas puras: largo, cómo se
 * escriben y cómo se generan. La huella que va a la base (HMAC con la pimienta) la calcula solo el
 * servidor: src/lib/servidor/privilegiado/pimienta.ts.
 *
 * Los dos son de **4 números** (decisión del jefe, 10 dic 2026: «debe de ser algo rápido», sirve
 * una sola vez; de 0816 a ese día fueron de 8). Telegram Gateway manda códigos de 4 a 8 números.
 * - Alta: 7 días (hoja, Telegram o compartido a mano).
 * - PIN nuevo: 10 minutos (lo manda la jefatura o el moderador).
 * Se escriben «0000», sin espacios. Lo que protege a un código tan corto sigue en la base (0816,
 * 0817): solo se busca entre los de la persona elegida (nombre primero; un número suelto no dice
 * nada), se anula al quinto intento fallido, sirve una vez, vence, y siguen los frenos por equipo,
 * unidad e IP. Como no se distinguen por el largo, el tipo lo dice la base al revisarlo.
 */

import { pinObvio } from "./pin-jefe";

export type TipoCodigo = "alta" | "pin";

/** Largo de los dos códigos: el único lugar donde se fija. */
export const LARGO_CODIGO = 4;

const FORMA_CODIGO = new RegExp(`^\\d{${LARGO_CODIGO}}$`);

/** Solo los dígitos de lo escrito (lo que va a la huella). */
export function normalizarCodigo(texto: string): string {
  return texto.replace(/\D/g, "");
}

/** ¿El texto (ya normalizado) tiene la forma de un código? */
export function codigoConForma(codigo: string): boolean {
  return FORMA_CODIGO.test(codigo);
}

/** « 48 29 » → «4829»: el código como se ve y se dicta, sin espacios. */
export function formatearCodigo(codigo: string): string {
  return normalizarCodigo(codigo);
}

/** Lo que se va escribiendo en el campo del código: solo números, 4 como mucho. */
export function escribiendoCodigo(texto: string): string {
  return normalizarCodigo(texto).slice(0, LARGO_CODIGO);
}

/**
 * ¿Es un código fácil de adivinar? La misma regla que el PIN de 4 del jefe (0603,
 * src/lib/acceso/pin-jefe.ts): iguales (0000), seguidos (1234, 9876), ABAB (1212), AABB (1122),
 * columnas del teclado (2580) y años 1900–2099. Solo se evita al generarlo.
 */
export function codigoTrivial(codigo: string): boolean {
  return pinObvio(codigo);
}

/**
 * Código nuevo con números aleatorios seguros (Web Crypto), sin sesgo: se descartan los bytes que
 * no caben en un múltiplo exacto de 10 (250–255). Si sale uno trivial (codigoTrivial), se genera
 * otro al azar.
 */
export function generarCodigo(
  aleatorio: (bytes: Uint8Array) => Uint8Array = (b) => globalThis.crypto.getRandomValues(b),
): string {
  for (let intento = 0; ; intento++) {
    let codigo = "";
    while (codigo.length < LARGO_CODIGO) {
      for (const byte of aleatorio(new Uint8Array(LARGO_CODIGO * 2))) {
        if (byte >= 250) continue;
        codigo += String(byte % 10);
        if (codigo.length === LARGO_CODIGO) break;
      }
    }
    if (!codigoTrivial(codigo)) return codigo;
    if (intento >= 100) throw new Error("No se pudo generar un código al azar.");
  }
}

/**
 * Referencia de la persona en el QR de la hoja: su uuid sin guiones (32 hex). Viaja en el
 * fragmento de la dirección (`#p=…&c=…`), que el navegador no manda al servidor ni pone en el
 * Referer; la página lo lee, lo manda por acción de servidor y lo borra de la barra.
 */
export function fragmentoDelQr(personaId: string, codigo: string): string {
  const ref = personaId.replace(/-/g, "").toLowerCase();
  return `#p=${ref}&c=${normalizarCodigo(codigo)}`;
}

/** Lee `#p=…&c=…`: la persona (uuid con guiones) y el código, o null si no tiene esa forma. */
export function leerFragmentoDelQr(
  fragmento: string,
): { personaId: string; codigo: string } | null {
  const datos = new URLSearchParams(fragmento.replace(/^#/, ""));
  const ref = (datos.get("p") ?? "").toLowerCase();
  const codigo = normalizarCodigo(datos.get("c") ?? "");
  if (!/^[0-9a-f]{32}$/.test(ref) || !codigoConForma(codigo)) return null;
  const personaId = `${ref.slice(0, 8)}-${ref.slice(8, 12)}-${ref.slice(12, 16)}-${ref.slice(16, 20)}-${ref.slice(20)}`;
  return { personaId, codigo };
}

/** «Ese código no es correcto. Te quedan 3 intentos.» (maqueta de Telegram, sección 2). */
export function mensajeIncorrecto(restantes: number | null): string {
  if (!restantes) return "Ese código no es correcto.";
  return `Ese código no es correcto. Te ${restantes === 1 ? "queda 1 intento" : `quedan ${restantes} intentos`}.`;
}
