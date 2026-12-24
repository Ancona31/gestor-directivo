/**
 * El taller de fotos (Web Worker): decodifica, recorta y comprime fuera del hilo principal. Lo crea
 * y le habla taller.ts. Al arrancar dice si este navegador puede (Safari de iPhone tiene
 * OffscreenCanvas con 2D en un Worker desde iOS 16.4); si no, todo sigue en el hilo principal.
 */
import { TRABAJOS, type Trabajos } from "./procesar-foto";

export type Pedido = {
  [K in keyof Trabajos]: { id: number; trabajo: K; args: Parameters<Trabajos[K]> };
}[keyof Trabajos];
export type Respuesta =
  { listo: boolean } | { id: number; valor: unknown } | { id: number; error: string };

const puesto = self as unknown as {
  postMessage(m: Respuesta, transferir?: Transferable[]): void;
  onmessage: ((e: MessageEvent<Pedido>) => void) | null;
};

/** Hace de verdad un JPEG de un punto: hay versiones donde OffscreenCanvas existe pero sin 2D. */
async function puede(): Promise<boolean> {
  try {
    const c = new OffscreenCanvas(1, 1);
    if (!c.getContext("2d")) return false;
    const jpeg = await c.convertToBlob({ type: "image/jpeg", quality: 0.8 });
    if (jpeg.type !== "image/jpeg") return false;
    (await createImageBitmap(jpeg)).close();
    return true;
  } catch {
    return false;
  }
}

puesto.onmessage = async ({ data }) => {
  try {
    const hacer = TRABAJOS[data.trabajo] as (...a: unknown[]) => Promise<unknown>;
    const valor = await hacer(...data.args);
    const vista = (valor as { vista?: unknown }).vista;
    puesto.postMessage({ id: data.id, valor }, vista instanceof ImageBitmap ? [vista] : []);
  } catch (e) {
    puesto.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};

void puede().then((listo) => puesto.postMessage({ listo }));
