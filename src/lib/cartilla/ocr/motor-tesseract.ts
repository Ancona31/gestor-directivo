/**
 * Motor Tesseract.js (por omisión): OCR clásico LSTM en un Web Worker, con los archivos de este
 * sitio (/ocr/<versión>/). Ver canal.ts para el resto de la lectura.
 */
import type { Worker as WorkerTesseract } from "tesseract.js";
import { lienzoDeGris, type MotorOcr, type PalabraMotor } from "./canal";
import type { Gris } from "./imagen";
import { archivo, leerManifiesto, Preparacion, tieneSimd } from "./preparacion";
import { RECURSOS_OCR, urlOcr } from "./recursos";

/** Altura objetivo (px) de la zona ampliada para la segunda lectura. */
const ALTURA_ZONA = 64;

interface PalabraTesseract extends PalabraMotor {
  symbols?: { text: string; confidence: number }[];
}

function palabrasDe(data: {
  blocks: { paragraphs: { lines: { words: PalabraTesseract[] }[] }[] }[] | null;
}): PalabraTesseract[] {
  return (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)),
  );
}

/** Preparación única del worker de Tesseract (descarga con progreso, luego arranque). */
export const preparacionTesseract = new Preparacion<WorkerTesseract>(async ({ descargar }) => {
  const m = await leerManifiesto();
  // Elegimos nosotros la variante del núcleo (así sabemos qué archivo bajar y medirlo).
  const nucleo = `${RECURSOS_OCR.nucleo}/tesseract-core${tieneSimd() ? "-simd" : ""}-lstm.wasm.js`;
  await descargar([
    archivo(m, RECURSOS_OCR.worker),
    archivo(m, nucleo),
    archivo(m, `${RECURSOS_OCR.idioma}/spa.traineddata.gz`),
  ]);
  const { createWorker, OEM } = await import("tesseract.js");
  return createWorker("spa", OEM.LSTM_ONLY, {
    workerPath: urlOcr(RECURSOS_OCR.worker),
    corePath: urlOcr(nucleo),
    langPath: urlOcr(RECURSOS_OCR.idioma),
    gzip: true,
    // Sin IndexedDB: el modelo ya quedó en la caché del service worker.
    cacheMethod: "none",
  });
});

export function motorTesseract(worker: WorkerTesseract): MotorOcr {
  return {
    nombre: "tesseract",
    async hoja(g: Gris) {
      await worker.setParameters({
        tessedit_pageseg_mode: "11" as never, // texto disperso: hoja con recuadros
        tessedit_char_whitelist: "",
      });
      const { data } = await worker.recognize(lienzoDeGris(g, 1, 0), {}, { blocks: true });
      return palabrasDe(data as never);
    },
    async renglon(g: Gris, listaBlanca: string) {
      await worker.setParameters({
        tessedit_pageseg_mode: "7" as never, // una línea
        tessedit_char_whitelist: listaBlanca,
      });
      // Tesseract lee mejor una línea con aire alrededor y letras de ~40 px.
      const ampliar = Math.min(3, Math.max(1, ALTURA_ZONA / g.alto));
      const { data } = await worker.recognize(lienzoDeGris(g, ampliar), {}, { blocks: true });
      return palabrasDe(data as never);
    },
  };
}
