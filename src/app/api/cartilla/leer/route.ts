import { connection, NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { BYTES_MAXIMOS_FOTO_LECTOR } from "@/lib/cartilla/proveedor";
import {
  estadoHttp,
  leerCuerpoAcotado,
  leerEnServidor,
  lectorDeModelo,
  type RespuestaLector,
} from "@/lib/servidor/cartilla";
import { dependenciasDelLector } from "@/lib/servidor/cartilla-dependencias";

/**
 * Lectura en el servidor con un modelo de visión. APAGADA por omisión: el lector por omisión es
 * el OCR local del navegador. Solo responde si LECTOR_CARTILLA=gemini y hay GEMINI_API_KEY.
 * La foto (comprimida en el navegador, en el cuerpo) se procesa en memoria y no se guarda; la
 * respuesta lleva solo nombre, NSS y agregado con su confianza, y no se cachea.
 */
export async function POST(request: NextRequest) {
  await connection();
  const lector = lectorDeModelo();
  let respuesta: RespuestaLector;
  if (!lector) {
    respuesta = {
      ok: false,
      codigo: "no_configurado",
      mensaje: "El lector no está disponible. Escribe los datos a mano.",
    };
  } else {
    try {
      respuesta = await leerEnServidor(
        { ...(await dependenciasDelLector()), lector, senal: request.signal },
        () => leerCuerpoAcotado(request.body, BYTES_MAXIMOS_FOTO_LECTOR),
      );
    } catch {
      respuesta = {
        ok: false,
        codigo: "servicio",
        mensaje: "El lector falló. Escribe los datos a mano.",
      };
    }
  }
  return NextResponse.json(respuesta, {
    status: estadoHttp(respuesta),
    headers: CABECERAS_SIN_RASTRO,
  });
}
