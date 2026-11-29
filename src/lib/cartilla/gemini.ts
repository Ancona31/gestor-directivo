/**
 * Proveedor real: Gemini API (Google), método generateContent con la foto en línea y salida
 * estructurada (JSON Schema). Se llama SOLO desde el servidor: la clave (GEMINI_API_KEY) entra
 * por parámetro desde src/lib/servidor/cartilla.ts y nunca llega al navegador.
 *
 * Según la documentación pública consultada el 29-nov-2026 (aistudio.google.com/docs:
 * structured-output, image-understanding, pricing). SIN PROBAR CONTRA EL SERVICIO REAL: en este
 * entorno no hay clave. Las pruebas usan un `fetch` inyectado.
 *
 * - Clave en la cabecera x-goog-api-key (nunca en la URL, para que no quede en bitácoras).
 * - generateContent no guarda la conversación (a diferencia de la API de Interactions, que la
 *   guarda salvo store=false). Con clave de nivel de paga Google no usa los datos para entrenar
 *   (AUDITORIA H-29).
 * - Tiempo máximo por intento, un solo reintento para fallas transitorias, errores tipados.
 * - Ningún mensaje de error copia el cuerpo de la respuesta (podría citar lo leído).
 */
import { ESQUEMA_LECTURA, validarLecturaCruda } from "./esquema";
import { INSTRUCCION_CARTILLA, PETICION_CARTILLA } from "./instruccion";
import {
  BYTES_MAXIMOS_FOTO_LECTOR,
  ErrorLector,
  type FotoCartilla,
  type LectorCartilla,
  type OpcionesLectura,
} from "./proveedor";
import type { LecturaCruda } from "./tipos";

export const HOST_GEMINI = "generativelanguage.googleapis.com";
/**
 * Modelo por omisión: el flash-lite vigente más barato con visión que no se retira pronto
 * (gemini-2.5-flash-lite y -flash se redirigen a 3.5-flash-lite el 1-dic-2026). Se cambia con
 * GEMINI_MODELO sin tocar código.
 */
export const MODELO_GEMINI_PREDETERMINADO = "gemini-3.5-flash-lite";
/** Tiempo máximo de cada intento. Dos intentos como máximo. */
export const MS_POR_INTENTO = 15_000;
/** Pausa antes del reintento. */
export const MS_ANTES_DE_REINTENTAR = 600;
/** Tope de tokens de salida (el JSON ocupa ~300; deja aire si el modelo piensa). */
export const TOKENS_MAXIMOS_SALIDA = 2048;

export interface OpcionesGemini {
  clave: string;
  modelo?: string;
  /** Inyectable para pruebas. */
  fetch?: typeof fetch;
  msPorIntento?: number;
  msAntesDeReintentar?: number;
}

/** Bytes → base64 sin depender de Buffer (corre igual en Node y en el entorno de pruebas). */
export function base64DeBytes(bytes: Uint8Array): string {
  let binario = "";
  const BLOQUE = 0x8000;
  for (let i = 0; i < bytes.length; i += BLOQUE) {
    binario += String.fromCharCode(...bytes.subarray(i, i + BLOQUE));
  }
  return btoa(binario);
}

/** Cuerpo de la petición a generateContent. */
export function cuerpoGemini(foto: FotoCartilla) {
  return {
    systemInstruction: { parts: [{ text: INSTRUCCION_CARTILLA }] },
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: foto.mime, data: base64DeBytes(foto.bytes) } },
          { text: PETICION_CARTILLA },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: ESQUEMA_LECTURA,
      maxOutputTokens: TOKENS_MAXIMOS_SALIDA,
      candidateCount: 1,
    },
  };
}

/** Razones de término que significan "el proveedor no quiso procesar la imagen". */
const RAZONES_BLOQUEO = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "IMAGE_SAFETY",
  "IMAGE_PROHIBITED_CONTENT",
  "IMAGE_RECITATION",
]);

interface ParteRespuesta {
  text?: unknown;
  thought?: unknown;
}

/** Saca la lectura de la respuesta de generateContent (ya parseada como JSON). */
export function lecturaDeRespuestaGemini(respuesta: unknown): LecturaCruda {
  const r = respuesta as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: { finishReason?: unknown; content?: { parts?: ParteRespuesta[] } }[];
  };
  if (r?.promptFeedback?.blockReason) {
    throw new ErrorLector("bloqueado", "El proveedor rechazó la imagen.");
  }
  const candidato = r?.candidates?.[0];
  if (!candidato) throw new ErrorLector("respuesta_invalida", "Respuesta sin candidatos.", true);
  const razon = typeof candidato.finishReason === "string" ? candidato.finishReason : "";
  if (RAZONES_BLOQUEO.has(razon)) {
    throw new ErrorLector("bloqueado", `El proveedor detuvo la lectura (${razon}).`);
  }
  if (razon && razon !== "STOP") {
    throw new ErrorLector("respuesta_invalida", `Lectura incompleta (${razon}).`, true);
  }
  // Los modelos que "piensan" pueden mandar partes de pensamiento: se ignoran.
  const texto = (candidato.content?.parts ?? [])
    .filter((p) => typeof p.text === "string" && p.thought !== true)
    .map((p) => p.text as string)
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorLector("respuesta_invalida", "La respuesta no es JSON.", true);
  }
  const lectura = validarLecturaCruda(json);
  if (!lectura)
    throw new ErrorLector("respuesta_invalida", "La respuesta no cumple el esquema.", true);
  return lectura;
}

function errorPorEstado(estado: number): ErrorLector {
  if (estado === 429) return new ErrorLector("cuota", "El proveedor limitó las peticiones.", true);
  if (estado >= 500) return new ErrorLector("servicio", `El proveedor falló (${estado}).`, true);
  if (estado === 401 || estado === 403) {
    return new ErrorLector("servicio", `El proveedor rechazó la clave (${estado}).`);
  }
  return new ErrorLector("servicio", `El proveedor rechazó la petición (${estado}).`);
}

async function esperar(ms: number, senal?: AbortSignal) {
  if (ms <= 0) return;
  await new Promise<void>((resolver) => {
    const t = setTimeout(resolver, ms);
    senal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolver();
    });
  });
}

export function crearLectorGemini(opciones: OpcionesGemini): LectorCartilla {
  const modelo = opciones.modelo?.trim() || MODELO_GEMINI_PREDETERMINADO;
  if (!/^[a-z0-9.-]{1,64}$/.test(modelo)) throw new Error("Nombre de modelo de Gemini inválido.");
  const hacerFetch = opciones.fetch ?? globalThis.fetch;
  const msPorIntento = opciones.msPorIntento ?? MS_POR_INTENTO;
  const pausa = opciones.msAntesDeReintentar ?? MS_ANTES_DE_REINTENTAR;
  const url = `https://${HOST_GEMINI}/v1beta/models/${modelo}:generateContent`;

  async function intento(cuerpo: string, senal?: AbortSignal): Promise<LecturaCruda> {
    const limite = AbortSignal.timeout(msPorIntento);
    const combinada = senal ? AbortSignal.any([senal, limite]) : limite;
    let respuesta: Response;
    try {
      respuesta = await hacerFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": opciones.clave },
        body: cuerpo,
        signal: combinada,
        cache: "no-store",
      });
    } catch (e) {
      if (senal?.aborted) throw e;
      if (limite.aborted) {
        throw new ErrorLector("tiempo_agotado", "El proveedor no respondió a tiempo.", true);
      }
      throw new ErrorLector("servicio", "No se pudo hablar con el proveedor.", true);
    }
    if (!respuesta.ok) {
      // Se descarta el cuerpo sin leerlo: no se copia a ningún mensaje.
      await respuesta.body?.cancel().catch(() => undefined);
      throw errorPorEstado(respuesta.status);
    }
    let json: unknown;
    try {
      json = await respuesta.json();
    } catch {
      if (limite.aborted) {
        throw new ErrorLector("tiempo_agotado", "El proveedor no respondió a tiempo.", true);
      }
      throw new ErrorLector("respuesta_invalida", "La respuesta no es JSON.", true);
    }
    return lecturaDeRespuestaGemini(json);
  }

  return {
    nombre: "gemini",
    async leer(foto: FotoCartilla, { senal }: OpcionesLectura = {}) {
      if (foto.bytes.length > BYTES_MAXIMOS_FOTO_LECTOR) {
        throw new ErrorLector("foto_invalida", "La foto pesa demasiado.");
      }
      const cuerpo = JSON.stringify(cuerpoGemini(foto));
      try {
        return await intento(cuerpo, senal);
      } catch (e) {
        // Reintento único, solo para fallas transitorias y si nadie canceló.
        if (!(e instanceof ErrorLector) || !e.reintentable || senal?.aborted) throw e;
        await esperar(pausa, senal);
        if (senal?.aborted) throw e;
        return intento(cuerpo, senal);
      }
    },
  };
}
