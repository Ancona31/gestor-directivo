/**
 * Web Worker de PaddleOCR: corre los dos modelos ONNX (detección y reconocimiento) con
 * onnxruntime-web en WebAssembly, fuera del hilo de la página para que la interfaz no se congele.
 * Recibe los bytes ya descargados (el runtime .wasm y los modelos); solo pide al sitio el
 * pegamento .mjs del runtime (24 KB, /ocr/ort/<versión>/), que next.config.ts deja fuera del
 * paquete para no copiar el .wasm de 15 MB a cada despliegue.
 * Un solo hilo: el sitio no está aislado entre orígenes (sin COOP/COEP), así que no hay
 * SharedArrayBuffer para los hilos de WebAssembly.
 */
import * as ort from "onnxruntime-web/wasm";

type Mensaje =
  | {
      id: number;
      tipo: "iniciar";
      pegamento: string;
      wasm: ArrayBuffer;
      det: ArrayBuffer;
      rec: ArrayBuffer;
    }
  | { id: number; tipo: "correr"; modelo: "det" | "rec"; datos: Float32Array; dims: number[] };

let det: ort.InferenceSession | null = null;
let rec: ort.InferenceSession | null = null;

const ambito = self as unknown as {
  onmessage: ((e: MessageEvent<Mensaje>) => void) | null;
  postMessage: (m: unknown, transferir?: Transferable[]) => void;
};

ambito.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.tipo === "iniciar") {
      ort.env.wasm.wasmPaths = { mjs: m.pegamento };
      ort.env.wasm.wasmBinary = m.wasm;
      ort.env.wasm.numThreads = 1;
      ort.env.logLevel = "error";
      const opciones: ort.InferenceSession.SessionOptions = {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      };
      det = await ort.InferenceSession.create(new Uint8Array(m.det), opciones);
      rec = await ort.InferenceSession.create(new Uint8Array(m.rec), opciones);
      ambito.postMessage({ id: m.id, ok: true });
      return;
    }
    const sesion = m.modelo === "det" ? det : rec;
    if (!sesion) throw new Error("Modelo sin iniciar");
    const salida = await sesion.run({
      [sesion.inputNames[0]]: new ort.Tensor("float32", m.datos, m.dims),
    });
    const t = salida[sesion.outputNames[0]];
    const datos = t.data as Float32Array;
    ambito.postMessage({ id: m.id, ok: true, datos, dims: t.dims }, [datos.buffer]);
  } catch (error) {
    ambito.postMessage({ id: m.id, ok: false, error: String(error) });
  }
};
