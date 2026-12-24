/**
 * Servidor del lector de cartilla. Dos cosas:
 *
 * 1. Registrar el USO del lector (siempre): queda en auditoria.lecturas que esta sesión usó el
 *    lector (objeto 'lector_cartilla', un id nuevo por lectura). Nunca lo que se leyó: ni nombre,
 *    ni NSS, ni la foto. Con freno de frecuencia por dispositivo.
 * 2. Leer en el servidor con un MODELO (opcional, APAGADO por omisión). El proveedor por
 *    omisión es el OCR local en el navegador (src/lib/cartilla/ocr/lector-local.ts): la foto no
 *    sale del dispositivo. Encender un modelo es configuración (LECTOR_CARTILLA=gemini y su
 *    clave); cambiar de modelo es este archivo (`lectorDeModelo`).
 *
 * La orquestación recibe sus dependencias (sesión, freno, auditoría, lector) para probarse sin
 * Supabase ni red; los route handlers de src/app/api/cartilla/ las conectan.
 */
import { randomUUID } from "node:crypto";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { crearLectorFalso } from "@/lib/cartilla/falso";
import { crearLectorGemini } from "@/lib/cartilla/gemini";
import { procesarLectura } from "@/lib/cartilla/procesar";
import {
  ErrorLector,
  fotoDeBytes,
  type CodigoErrorLector,
  type LectorCartilla,
} from "@/lib/cartilla/proveedor";
import type { ResultadoCartilla } from "@/lib/cartilla/tipos";

/**
 * Dónde se lee la foto:
 *   local   en el navegador con Tesseract.js (por omisión; sin clave, sin costo, sin red).
 *   modelo  en el servidor con un modelo de visión (hoy Gemini). Requiere su clave.
 *   falso   proveedor falso en el servidor (solo fuera de producción, para desarrollo).
 */
export type ModoLector = "local" | "modelo" | "falso";

/** Lee la configuración (variables de entorno del servidor). Nunca expone la clave. */
export function modoLector(entorno: NodeJS.ProcessEnv = process.env): ModoLector {
  const pedido = (entorno.LECTOR_CARTILLA ?? "local").trim().toLowerCase();
  if (pedido === "gemini" && entorno.GEMINI_API_KEY?.trim()) return "modelo";
  if (pedido === "falso" && entorno.NODE_ENV !== "production") return "falso";
  return "local";
}

/**
 * El lector de modelo configurado, o null si está apagado. Cambiar de proveedor (otro modelo,
 * p. ej. Claude) = otra rama aquí con su propio archivo en src/lib/cartilla/.
 */
export function lectorDeModelo(entorno: NodeJS.ProcessEnv = process.env): LectorCartilla | null {
  const modo = modoLector(entorno);
  if (modo === "falso") return crearLectorFalso();
  if (modo !== "modelo") return null;
  return crearLectorGemini({
    clave: entorno.GEMINI_API_KEY!.trim(),
    modelo: entorno.GEMINI_MODELO,
  });
}

/** Freno por dispositivo: lecturas por ventana. Holgado para un ingreso con reintentos. */
export const LIMITE_LECTOR = { maximo: 20, ventanaSegundos: 600 } as const;

/** Quién usa el lector: la sesión de dispositivo (personal) o el jefe con su cuenta. */
export type Usuario = { tipo: "dispositivo"; id: string } | { tipo: "jefe"; id: string };

export interface Dependencias {
  usuario: () => Promise<Usuario | null | typeof SIN_COMPROBAR>;
  /** Cuenta un uso en la ventana; true si sigue dentro del límite. */
  frenar: (clave: string) => Promise<boolean>;
  /** Deja constancia del uso (sin contenido). */
  auditar: (idLectura: string) => Promise<void>;
}

export type RespuestaLector =
  | { ok: true; resultado: ResultadoCartilla }
  | { ok: false; codigo: CodigoErrorLector | "sin_sesion" | "limite"; mensaje: string };

/** Estado HTTP de cada código. */
export function estadoHttp(r: RespuestaLector): number {
  if (r.ok) return 200;
  switch (r.codigo) {
    case "sin_sesion":
      return 401;
    case "limite":
    case "cuota":
      return 429;
    case "no_configurado":
      return 503;
    case "foto_invalida":
      return 422;
    case "tiempo_agotado":
      return 504;
    default:
      return 502;
  }
}

/** Mensajes para la persona: cortos, sin detalle técnico ni nada de lo leído. */
const MENSAJES: Record<Exclude<RespuestaLector, { ok: true }>["codigo"], string> = {
  sin_sesion: "Tu sesión terminó. Vuelve a entrar con el enlace del servicio.",
  limite: "Se usó el lector muchas veces seguidas. Espera unos minutos o escribe los datos.",
  no_configurado: "El lector no está disponible. Escribe los datos a mano.",
  foto_invalida: "No se pudo usar esa foto. Toma otra o escribe los datos.",
  tiempo_agotado: "El lector tardó demasiado. Intenta otra vez o escribe los datos.",
  cuota: "El lector está ocupado. Intenta en un momento o escribe los datos.",
  servicio: "El lector falló. Intenta otra vez o escribe los datos.",
  respuesta_invalida: "No se pudo leer la cartilla. Intenta otra vez o escribe los datos.",
  bloqueado: "El lector no aceptó la foto. Escribe los datos a mano.",
};

function fallo(codigo: Exclude<RespuestaLector, { ok: true }>["codigo"]): RespuestaLector {
  return { ok: false, codigo, mensaje: MENSAJES[codigo] };
}

/** Sesión, freno y auditoría: lo común a "registrar uso" y "leer en servidor". */
async function autorizarUso(dep: Dependencias): Promise<RespuestaLector | null> {
  const usuario = await dep.usuario();
  if (usuario === SIN_COMPROBAR)
    return { ok: false, codigo: "servicio", mensaje: TEXTO_SIN_COMPROBAR };
  if (!usuario) return fallo("sin_sesion");
  // El freno se cuenta antes de todo, en su propia llamada (ver app.registrar_intento).
  if (!(await dep.frenar(`lector_cartilla:${usuario.tipo}:${usuario.id}`))) return fallo("limite");
  await dep.auditar(randomUUID());
  return null;
}

/** Registra que se usó el lector local (en el navegador). */
export async function registrarUsoLector(dep: Dependencias): Promise<RespuestaLector | null> {
  return autorizarUso(dep);
}

/** Lee la foto en el servidor con el modelo configurado. La foto no se guarda en ningún lado. */
export async function leerEnServidor(
  dep: Dependencias & { lector: LectorCartilla | null; senal?: AbortSignal },
  bytes: () => Promise<Uint8Array>,
): Promise<RespuestaLector> {
  if (!dep.lector) return fallo("no_configurado");
  const negado = await autorizarUso(dep);
  if (negado) return negado;
  try {
    const foto = fotoDeBytes(await bytes());
    const cruda = await dep.lector.leer(foto, { senal: dep.senal });
    return { ok: true, resultado: procesarLectura(cruda) };
  } catch (e) {
    if (e instanceof ErrorLector) return fallo(e.codigo);
    return fallo("servicio");
  }
}

/**
 * Lee el cuerpo de la petición con tope de bytes (no confía en Content-Length): corta en cuanto
 * se pasa, sin juntar el resto en memoria.
 */
export async function leerCuerpoAcotado(
  cuerpo: ReadableStream<Uint8Array> | null,
  maximo: number,
): Promise<Uint8Array> {
  if (!cuerpo) throw new ErrorLector("foto_invalida", "Petición sin foto.");
  const lector = cuerpo.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > maximo) {
      await lector.cancel().catch(() => undefined);
      throw new ErrorLector("foto_invalida", "La foto pesa demasiado.");
    }
    partes.push(value);
  }
  const salida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}
