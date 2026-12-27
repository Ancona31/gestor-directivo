import { TOPE_ARCHIVOS_POR_PETICION } from "@/lib/archivos/ids";
import { FallaDeLectura, leerApi } from "@/lib/navegacion/leer-api";
import { crearLote } from "@/lib/navegacion/lote";

export interface Direccion {
  url: string;
  mime: string;
}

/**
 * La dirección firmada (60 s) de un adjunto. Las de una tarjeta se piden juntas, en una sola petición
 * fuera de la cola de acciones; cada archivo deja su propia lectura «ver» en la bitácora.
 */
const pedirDireccion = crearLote<Direccion>(
  async (ids) => {
    const r = await leerApi(`/api/censo/adjuntos/direcciones?archivos=${ids.join(",")}`);
    return ((await r.json()) as { valor: Record<string, Direccion> }).valor;
  },
  { tope: TOPE_ARCHIVOS_POR_PETICION },
);

/** Para archivos grandes: cuánto va, y dejar de bajarlo si se cierra. */
export interface OpcionesDeBajada {
  alAvanzar?: (bytes: number) => void;
  senal?: AbortSignal;
}

const NO_ABRE = "No se pudo abrir el archivo. Revisa la conexión y reintenta.";

/** Baja el archivo de su dirección. Nunca de caché: vence en 60 s y es clínico. */
export async function bajarDe(
  url: string,
  { alAvanzar, senal }: OpcionesDeBajada = {},
): Promise<Blob> {
  const resp = await fetch(url, { cache: "no-store", signal: senal }).catch(() => null);
  if (!resp?.ok) throw new FallaDeLectura(NO_ABRE);
  return (alAvanzar && resp.body ? contando(resp, resp.body, alAvanzar) : resp.blob()).catch(() => {
    throw new FallaDeLectura(NO_ABRE);
  });
}

async function contando(
  resp: Response,
  cuerpo: ReadableStream<Uint8Array<ArrayBuffer>>,
  alAvanzar: (bytes: number) => void,
) {
  const partes: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  const lector = cuerpo.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value);
    alAvanzar((bytes += value.length));
  }
  return new Blob(partes, { type: resp.headers.get("content-type") ?? "" });
}

/** Abre el archivo (dirección firmada de vida corta, registrada) y lo trae a memoria. */
export async function bajarAdjunto(archivoId: string, o?: OpcionesDeBajada): Promise<Blob> {
  const d = await pedirDireccion(archivoId);
  if (!d) throw new FallaDeLectura("Este archivo ya no está disponible.");
  return bajarDe(d.url, o);
}

/** Volver a enseñar algo que ya está en memoria: su lectura «ver», sin firmar ni bajar nada. */
export async function registrarApertura(archivoId: string): Promise<boolean> {
  const r = await leerApi(`/api/censo/adjuntos/direcciones?archivos=${archivoId}&registrar=1`);
  return ((await r.json()) as { valor: string[] }).valor.includes(archivoId);
}
