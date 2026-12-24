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

const NO_ABRE = "No se pudo abrir el archivo. Revisa la conexión y reintenta.";

/** Baja el archivo de su dirección. Nunca de caché: vence en 60 s y es clínico. */
export async function bajarDe(url: string): Promise<Blob> {
  const resp = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!resp?.ok) throw new FallaDeLectura(NO_ABRE);
  return resp.blob().catch(() => {
    throw new FallaDeLectura(NO_ABRE);
  });
}

/** Abre el archivo (dirección firmada de vida corta, registrada) y lo trae a memoria. */
export async function bajarAdjunto(archivoId: string): Promise<Blob> {
  const d = await pedirDireccion(archivoId);
  if (!d) throw new FallaDeLectura("Este archivo ya no está disponible.");
  return bajarDe(d.url);
}

/** Volver a enseñar algo que ya está en memoria: su lectura «ver», sin firmar ni bajar nada. */
export async function registrarApertura(archivoId: string): Promise<boolean> {
  const r = await leerApi(`/api/censo/adjuntos/direcciones?archivos=${archivoId}&registrar=1`);
  return ((await r.json()) as { valor: string[] }).valor.includes(archivoId);
}
