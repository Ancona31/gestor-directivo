/**
 * Formas de leer una foto desde el navegador, todas con la misma firma para la pieza de
 * interfaz (src/componentes/cartilla/LectorCartilla.tsx):
 *   leerConLectorLocal  OCR en el dispositivo (por omisión). Antes avisa al servidor del uso
 *                       (auditoría y freno), sin mandar la foto ni lo leído.
 *   leerConServidor     manda la foto comprimida a /api/cartilla/leer (modelo; apagado salvo
 *                       configuración).
 *   leerConFalso        proveedor falso (muestra y pruebas).
 * Solo navegador.
 */
import { comprimirFoto } from "@/lib/archivos/comprimir";
import { crearLectorFalso, type EscenarioFalso } from "./falso";
import { procesarLectura } from "./procesar";
import { ErrorLector, fotoDeBytes, type CodigoErrorLector, type LectorCartilla } from "./proveedor";
import type { ResultadoCartilla } from "./tipos";

export type RespuestaLectura =
  | { ok: true; resultado: ResultadoCartilla }
  | { ok: false; codigo: CodigoErrorLector | "sin_sesion" | "limite"; mensaje: string };

export type EtapaLectura = "preparando" | "leyendo";

export interface OpcionesLeer {
  senal?: AbortSignal;
  alProgresar?: (etapa: EtapaLectura, fraccion: number) => void;
}

export type FuncionLeer = (archivo: Blob, opciones?: OpcionesLeer) => Promise<RespuestaLectura>;

const MENSAJE_GENERICO = "No se pudo leer la cartilla. Intenta otra vez o escribe los datos.";

function respuestaDeError(e: unknown): RespuestaLectura {
  if (e instanceof ErrorLector) {
    return {
      ok: false,
      codigo: e.codigo,
      mensaje:
        e.codigo === "foto_invalida"
          ? "No se pudo usar esa foto. Toma otra o escribe los datos."
          : MENSAJE_GENERICO,
    };
  }
  return { ok: false, codigo: "servicio", mensaje: MENSAJE_GENERICO };
}

async function bytesComprimidos(archivo: Blob): Promise<Uint8Array> {
  // Reducir y volver a codificar también quita el EXIF (ubicación, modelo del teléfono).
  const comprimida = await comprimirFoto(archivo);
  return new Uint8Array(await comprimida.arrayBuffer());
}

/** Lee con un proveedor que corre aquí mismo (local o falso). */
async function leerAqui(
  lector: LectorCartilla,
  archivo: Blob,
  opciones: OpcionesLeer,
): Promise<RespuestaLectura> {
  try {
    const foto = fotoDeBytes(await bytesComprimidos(archivo));
    const cruda = await lector.leer(foto, { senal: opciones.senal });
    return { ok: true, resultado: procesarLectura(cruda) };
  } catch (e) {
    return respuestaDeError(e);
  }
}

/** Avisa al servidor que se va a usar el lector local. null si se puede seguir. */
export async function registrarUso(senal?: AbortSignal): Promise<RespuestaLectura | null> {
  try {
    const r = await fetch("/api/cartilla/uso", {
      method: "POST",
      signal: senal,
      cache: "no-store",
    });
    if (r.status === 204) return null;
    const cuerpo = (await r.json().catch(() => null)) as RespuestaLectura | null;
    if (cuerpo && !cuerpo.ok) return cuerpo;
  } catch {
    // Sin red o sin servidor: sin auditoría no se lee.
  }
  return {
    ok: false,
    codigo: "servicio",
    mensaje: "El lector no está disponible. Escribe los datos.",
  };
}

export function leerConLectorLocal({ auditar = true }: { auditar?: boolean } = {}): FuncionLeer {
  return async (archivo, opciones = {}) => {
    if (auditar) {
      const negado = await registrarUso(opciones.senal);
      if (negado) return negado;
    }
    const { crearLectorLocal } = await import("./ocr/lector-local");
    return leerAqui(crearLectorLocal({ alProgresar: opciones.alProgresar }), archivo, opciones);
  };
}

/** Empieza a bajar el lector local (al tocar "Tomar foto"). Errores silenciosos: se reintenta al leer. */
export function precargarLectorLocal(): void {
  void import("./ocr/lector-local").then((m) => m.precargarLectorLocal()).catch(() => undefined);
}

export function leerConServidor(): FuncionLeer {
  return async (archivo, opciones = {}) => {
    try {
      const bytes = await bytesComprimidos(archivo);
      opciones.alProgresar?.("leyendo", 0);
      const r = await fetch("/api/cartilla/leer", {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: bytes as BodyInit,
        signal: opciones.senal,
        cache: "no-store",
      });
      const cuerpo = (await r.json()) as RespuestaLectura;
      return cuerpo;
    } catch (e) {
      return respuestaDeError(e);
    }
  };
}

export function leerConFalso(escenario: EscenarioFalso, demoraMs = 700): FuncionLeer {
  return (archivo, opciones = {}) =>
    leerAqui(crearLectorFalso({ escenario, demoraMs }), archivo, opciones);
}
