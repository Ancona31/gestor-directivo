/**
 * Proveedor local: OCR en el navegador del usuario, con el motor elegido por configuración.
 * La foto no sale del dispositivo: sin red (salvo bajar los archivos del lector la primera vez,
 * desde este mismo sitio), sin clave y sin costo por lectura.
 *
 *   tesseract  Tesseract.js (por omisión): ~3.6 MB la primera vez.
 *   paddle     PaddleOCR PP-OCRv5 móvil con onnxruntime-web: ~15 MB la primera vez.
 * Se elige con NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR ("tesseract" | "paddle"; se incrusta al
 * compilar). El canal (rótulos, zonas, Luhn, CURP, confianza) es el mismo: canal.ts.
 *
 * Solo navegador. Los motores se importan de forma diferida (no pesan en la página hasta que se
 * toca "Tomar foto").
 */
import type { FotoCartilla, LectorCartilla, OpcionesLectura } from "../proveedor";
import { ErrorLector } from "../proveedor";
import { leerConMotor, type MotorOcr, type Tiempos } from "./canal";
import type { Preparacion } from "./preparacion";

export type MotorLocal = "tesseract" | "paddle";

/** Motor de omisión (configuración pública; Tesseract hasta que el dueño decida otra cosa). */
export function motorPorOmision(): MotorLocal {
  return process.env.NEXT_PUBLIC_LECTOR_CARTILLA_MOTOR === "paddle" ? "paddle" : "tesseract";
}

/** Preparación (descarga con progreso + arranque) de un motor. */
export async function preparacionDe(motor: MotorLocal): Promise<Preparacion<unknown>> {
  if (motor === "paddle") return (await import("./paddle/motor-paddle")).preparacionPaddle;
  return (await import("./motor-tesseract")).preparacionTesseract;
}

async function motorListo(motor: MotorLocal): Promise<MotorOcr> {
  if (motor === "paddle") {
    const m = await import("./paddle/motor-paddle");
    return m.motorPaddle(await m.preparacionPaddle.obtener());
  }
  const m = await import("./motor-tesseract");
  return m.motorTesseract(await m.preparacionTesseract.obtener());
}

/** Empieza a bajar y arrancar el motor (al tocar "Tomar foto"); el error queda en su estado. */
export async function precargarLectorLocal(motor: MotorLocal = motorPorOmision()): Promise<void> {
  await (await preparacionDe(motor)).obtener();
}

export interface OpcionesLectorLocal {
  motor?: MotorLocal;
  /** Tiempos de cada paso (para medir). */
  alTerminar?: (tiempos: Tiempos & { preparar: number }) => void;
}

export function crearLectorLocal(opciones: OpcionesLectorLocal = {}): LectorCartilla {
  const motor = opciones.motor ?? motorPorOmision();
  return {
    nombre: `local-${motor}`,
    async leer(foto: FotoCartilla, { senal }: OpcionesLectura = {}) {
      const t0 = performance.now();
      let ocr: MotorOcr;
      try {
        ocr = await motorListo(motor);
      } catch {
        throw new ErrorLector(
          "no_configurado",
          "No se pudo descargar el lector. Revisa la conexión e intenta otra vez.",
        );
      }
      const preparar = performance.now() - t0;
      if (senal?.aborted) throw new ErrorLector("tiempo_agotado", "Lectura cancelada.");
      try {
        const { lectura, tiempos } = await leerConMotor(ocr, foto, senal);
        opciones.alTerminar?.({ ...tiempos, preparar });
        return lectura;
      } catch (e) {
        if (e instanceof ErrorLector) throw e;
        throw new ErrorLector("servicio", "El lector local no pudo procesar la foto.");
      }
    },
  };
}
