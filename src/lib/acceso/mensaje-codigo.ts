import { diaCorto } from "./accesos-jefatura";
import { formatearCodigo, type TipoCodigo } from "./codigos";
import { fechaEn } from "@/lib/dominio/fechas";
import { fechaCorta } from "@/lib/dominio/plantilla";

/**
 * Mensaje para compartir un código a mano (maqueta de Telegram, sección 3: menú de compartir del
 * teléfono o «Copiar mensaje» en computadora). Aquí sí va todo: dirección, código e instrucciones
 * (lo que Telegram Gateway no deja poner). Lo arma el servidor (envio-codigos.ts) con el código
 * que solo él tiene en claro.
 */

/** Tratamientos que van pegados al primer nombre («Dra. Wendy»). */
const TRATAMIENTOS = /^(dr|dra|enf|lic|mtro|mtra|psic|qfb|nut|ing|sr|sra|srita)\.?$/i;

/** «Dra. Wendy Recién Llegada» → «Dra. Wendy»; «Ana Uno» → «Ana». */
export function tratamientoYPrimerNombre(nombre: string): string {
  const palabras = nombre.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (palabras.length === 0) return "";
  if (TRATAMIENTOS.test(palabras[0]) && palabras.length > 1) return `${palabras[0]} ${palabras[1]}`;
  return palabras[0];
}

export interface DatosMensaje {
  /** Nombre completo de la persona. */
  nombre: string;
  /** Servicio («Cirugía General»). */
  servicio: string;
  /** Dirección fija del hospital, sin «https://» («entrar.ejemplo.mx/h/hgz-demo»). */
  direccion: string;
  /** El código (4 números; se escribe «0000»). */
  codigo: string;
  tipo: TipoCodigo;
  /** Cuándo vence (solo se usa el de alta: «vence el 17 dic»). */
  venceEn: string;
  /** Suplente de fuera que aún no empieza: su primer día (AAAA-MM-DD). Antes no entra. */
  desde?: string | null;
  /** Zona IANA de su unidad. */
  zona: string;
  ahora?: Date;
}

/**
 * «Hola, Dra. Wendy. Para entrar a Argus de Cirugía General:
 *  1. Abre entrar.ejemplo.mx/h/hgz-demo
 *  2. Toca «Tengo un código» y escribe tu nombre
 *  3. Tu código: 4829
 *  Sirve una vez y vence el 17 dic. No lo compartas.»
 * El de PIN nuevo: paso 2 «Toca «Olvidé mi PIN» y escribe tu nombre» y «Sirve una vez y dura 10
 * minutos.».
 */
export function mensajeParaCompartir(d: DatosMensaje): string {
  const ahora = d.ahora ?? new Date();
  const anio = Number(fechaEn(ahora, d.zona).slice(0, 4));
  const paso2 =
    d.tipo === "alta"
      ? "Toca «Tengo un código» y escribe tu nombre"
      : "Toca «Olvidé mi PIN» y escribe tu nombre";
  const cierre =
    d.tipo === "alta"
      ? `Sirve una vez${d.desde ? ` desde el ${fechaCorta(d.desde, anio)}` : ""} y vence el ${diaCorto(d.venceEn, ahora, d.zona)}. No lo compartas.`
      : "Sirve una vez y dura 10 minutos.";
  return [
    `Hola, ${tratamientoYPrimerNombre(d.nombre)}. Para entrar a Argus de ${d.servicio}:`,
    `1. Abre ${d.direccion.replace(/^https?:\/\//, "")}`,
    `2. ${paso2}`,
    `3. Tu código: ${formatearCodigo(d.codigo)}`,
    cierre,
  ].join("\n");
}

/** «999 555 0177» para la ficha; «···· 0177» tapado para listas y mensajes. */
export function telefonoLegible(telefono: string): string {
  return /^\d{10}$/.test(telefono)
    ? `${telefono.slice(0, 3)} ${telefono.slice(3, 6)} ${telefono.slice(6)}`
    : telefono;
}

/**
 * Revisión al escribir el teléfono (maqueta, sección 1): 10 números exactos (espacios, guiones y
 * paréntesis no cuentan; un «+52» delante, tampoco). Devuelve los 10 dígitos, null si está vacío,
 * o el problema.
 */
export function revisarTelefono(
  texto: string,
): { ok: true; telefono: string | null } | { ok: false; error: string } {
  const limpio = texto.trim();
  if (!limpio) return { ok: true, telefono: null };
  if (/[^\d\s().+-]/.test(limpio)) return { ok: false, error: "Solo números." };
  let d = limpio.replace(/\D/g, "");
  if (limpio.startsWith("+") && d.length === 12 && d.startsWith("52")) d = d.slice(2);
  const n = Math.abs(10 - d.length);
  const numeros = n === 1 ? "1 número" : `${n} números`;
  if (d.length < 10) return { ok: false, error: `${n === 1 ? "Falta" : "Faltan"} ${numeros}.` };
  if (d.length > 10) return { ok: false, error: `${n === 1 ? "Sobra" : "Sobran"} ${numeros}.` };
  return { ok: true, telefono: d };
}
