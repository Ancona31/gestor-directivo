/**
 * Motor PaddleOCR (PP-OCRv5 móvil: detección + reconocimiento latino) con onnxruntime-web en un
 * Web Worker, todo en el navegador. Opcional (configuración): el de omisión es Tesseract.
 * Comparte con Tesseract todo el canal (canal.ts): rótulos, zonas, listas blancas, Luhn,
 * comprobaciones con la CURP y confianza por campo.
 */
import type { MotorOcr, PalabraMotor } from "../canal";
import type { Gris } from "../imagen";
import { archivo, leerManifiesto, Preparacion } from "../preparacion";
import { RECURSOS_PADDLE, urlOcr } from "../recursos";
import diccionarioJson from "./diccionario-latin.json";
import {
  cajasDeMapa,
  decodificarCtc,
  indicesPermitidos,
  insertarEspacios,
  palabrasDeRenglon,
  tensorDeteccion,
  tensorReconocimiento,
  type Tensor,
} from "./posproceso";

const DICCIONARIO = diccionarioJson as string[];
/** Renglones por lote de reconocimiento (agrupados por ancho parecido). */
const LOTE = 6;
/** Fracción de la altura de la caja de detección que es aire (arriba y abajo, cada uno). */
const AIRE_VERTICAL = 0.22;

interface Trabajador {
  correr(modelo: "det" | "rec", t: Tensor): Promise<Tensor>;
}

function conectar(worker: Worker): {
  pedir: (
    m: Record<string, unknown>,
    transferir?: Transferable[],
  ) => Promise<Tensor & { ok: true }>;
} {
  let siguiente = 1;
  const pendientes = new Map<
    number,
    (r: { ok: boolean; error?: string } & Partial<Tensor>) => void
  >();
  worker.onmessage = (
    e: MessageEvent<{ id: number; ok: boolean; error?: string } & Partial<Tensor>>,
  ) => {
    pendientes.get(e.data.id)?.(e.data);
    pendientes.delete(e.data.id);
  };
  return {
    pedir: (m, transferir = []) =>
      new Promise((resolver, rechazar) => {
        const id = siguiente++;
        pendientes.set(id, (r) =>
          r.ok
            ? resolver(r as Tensor & { ok: true })
            : rechazar(new Error(r.error ?? "Error del motor")),
        );
        worker.postMessage({ ...m, id }, transferir);
      }),
  };
}

/** Preparación única: descarga runtime y modelos con progreso, y arranca el worker. */
export const preparacionPaddle = new Preparacion<Trabajador>(async ({ descargar }) => {
  const m = await leerManifiesto();
  const [wasm, det, rec] = await descargar([
    archivo(m, RECURSOS_PADDLE.runtime),
    archivo(m, RECURSOS_PADDLE.deteccion),
    archivo(m, RECURSOS_PADDLE.reconocimiento),
  ]);
  const worker = new Worker(new URL("./trabajador.ts", import.meta.url), { type: "module" });
  const canal = conectar(worker);
  try {
    await canal.pedir(
      { tipo: "iniciar", pegamento: urlOcr(RECURSOS_PADDLE.pegamento), wasm, det, rec },
      [wasm, det, rec],
    );
  } catch (e) {
    worker.terminate();
    throw e;
  }
  return {
    async correr(modelo, t) {
      const r = await canal.pedir({ tipo: "correr", modelo, datos: t.datos, dims: t.dims }, [
        t.datos.buffer,
      ]);
      return { datos: r.datos, dims: r.dims };
    },
  };
});

/** Recorta (en grises) una caja de la hoja. */
function recorte(g: Gris, c: { x0: number; y0: number; x1: number; y1: number }): Gris {
  const x0 = Math.max(0, Math.floor(c.x0));
  const y0 = Math.max(0, Math.floor(c.y0));
  const x1 = Math.min(g.ancho, Math.ceil(c.x1));
  const y1 = Math.min(g.alto, Math.ceil(c.y1));
  const ancho = Math.max(1, x1 - x0);
  const alto = Math.max(1, y1 - y0);
  const datos = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) {
    datos.set(
      g.datos.subarray((y0 + y) * g.ancho + x0, (y0 + y) * g.ancho + x0 + ancho),
      y * ancho,
    );
  }
  return { ancho, alto, datos };
}

/** Reconoce recortes en lotes de ancho parecido; devuelve las palabras de cada uno. */
async function reconocer(
  t: Trabajador,
  recortes: { g: Gris; caja: { x0: number; y0: number; x1: number; y1: number } }[],
  permitidos?: Set<number>,
): Promise<PalabraMotor[][]> {
  const orden = recortes
    .map((_, i) => i)
    .sort((a, b) => {
      const ra = recortes[a].g.ancho / recortes[a].g.alto;
      const rb = recortes[b].g.ancho / recortes[b].g.alto;
      return ra - rb;
    });
  const salida: PalabraMotor[][] = new Array(recortes.length);
  for (let i = 0; i < orden.length; i += LOTE) {
    const indices = orden.slice(i, i + LOTE);
    const { tensor, anchos } = tensorReconocimiento(indices.map((k) => recortes[k].g));
    const r = await t.correr("rec", tensor);
    const [n, pasos, clases] = r.dims;
    for (let j = 0; j < n; j++) {
      const fila = r.datos.subarray(j * pasos * clases, (j + 1) * pasos * clases);
      const decodificados = decodificarCtc(fila, pasos, clases, DICCIONARIO, permitidos);
      // En la segunda pasada (renglón con lista blanca) se reponen los espacios perdidos.
      const caracteres = permitidos ? insertarEspacios(decodificados) : decodificados;
      const k = indices[j];
      salida[k] = palabrasDeRenglon(caracteres, recortes[k].caja, anchos[j]);
    }
  }
  return salida;
}

export function motorPaddle(t: Trabajador): MotorOcr {
  return {
    nombre: "paddle",
    async hoja(g: Gris) {
      const entrada = tensorDeteccion(g);
      const [, , H, W] = entrada.dims;
      const mapa = await t.correr("det", entrada);
      const sx = g.ancho / W;
      const sy = g.alto / H;
      const cajas = cajasDeMapa(mapa.datos, W, H).map((c) => ({
        x0: c.x0 * sx,
        y0: c.y0 * sy,
        x1: c.x1 * sx,
        y1: c.y1 * sy,
      }));
      const palabras = await reconocer(
        t,
        cajas.map((caja) => ({ g: recorte(g, caja), caja })),
      );
      // La caja de detección trae aire arriba y abajo (el "unclip"); para ubicar rótulos y
      // zonas se reporta la franja del texto, como la entrega Tesseract.
      return palabras.flat().map((p) => {
        const h = p.bbox.y1 - p.bbox.y0;
        return {
          ...p,
          bbox: { ...p.bbox, y0: p.bbox.y0 + h * AIRE_VERTICAL, y1: p.bbox.y1 - h * AIRE_VERTICAL },
        };
      });
    },
    async renglon(g: Gris, listaBlanca: string) {
      const [palabras] = await reconocer(
        t,
        [{ g, caja: { x0: 0, y0: 0, x1: g.ancho, y1: g.alto } }],
        indicesPermitidos(listaBlanca, DICCIONARIO),
      );
      return palabras;
    },
  };
}
