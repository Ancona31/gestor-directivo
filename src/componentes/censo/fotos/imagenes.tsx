"use client";

/**
 * Las imágenes de los adjuntos, al momento y en memoria (f1, 0660; antes en ResultadoDePendiente).
 *
 *  - Cada archivo se abre con su URL firmada de 60 s (la apertura queda registrada en la base), se
 *    baja con `cache: "no-store"` y vive como blob en memoria; nada se guarda en el navegador ni en
 *    el service worker.
 *  - `ProveedorImagenes`: mientras una hoja de fotos está abierta (completados, evolución, detalle,
 *    visor, comparar), cada archivo se abre UNA vez y lo comparten la miniatura, la foto en grande y
 *    la comparación; no se registra una apertura por cada vista. Al cerrarse todo, se libera.
 *    Sin proveedor, cada imagen se abre por su cuenta (como antes).
 *  - Las fotos de los pendientes se guardan como PDF de una hoja: se saca su foto tal cual; de un PDF
 *    que no armó la app se dibuja la primera hoja con pdf.js.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { urlAdjunto } from "@/app/(personal)/_piso/acciones-visor-adjuntos";
import { jpegsDePdfPropio } from "@/lib/archivos/pdf-fotos";
import type { Adjunto } from "@/lib/dominio/censo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

export type CargaImagen =
  { url: string; error?: undefined } | { url?: undefined; error: string } | null;

const NO_ABRE = "No se pudo abrir";

/** La primera hoja de un PDF en una imagen (blob:): su foto, si lo armó la app; si no, dibujada. */
export async function primeraHoja(blob: Blob, ppp: number): Promise<string> {
  const datos = new Uint8Array(await blob.arrayBuffer());
  const foto = jpegsDePdfPropio(datos)?.[0];
  if (foto) return URL.createObjectURL(new Blob([foto as BlobPart], { type: "image/jpeg" }));
  const { cargarPdfjs } = await import("@/componentes/impresion/pdf");
  const pdfjs = await cargarPdfjs();
  const tarea = pdfjs.getDocument({ data: datos });
  try {
    const doc = await tarea.promise;
    const pagina = await doc.getPage(1);
    const base = pagina.getViewport({ scale: 1 });
    const vista = pagina.getViewport({
      scale: Math.min(ppp / 72, 2048 / Math.max(base.width, base.height)),
    });
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.ceil(vista.width);
    lienzo.height = Math.ceil(vista.height);
    await pagina.render({ canvas: lienzo, viewport: vista, background: "#ffffff" }).promise;
    const imagen = await new Promise<Blob>((listo, falla) =>
      lienzo.toBlob((b) => (b ? listo(b) : falla(new Error("Sin imagen"))), "image/png"),
    );
    lienzo.width = 0;
    lienzo.height = 0;
    return URL.createObjectURL(imagen);
  } finally {
    void tarea.destroy();
  }
}

/** Abre el archivo (URL firmada de vida corta, registrada) y lo trae a memoria. */
export async function bajarAdjunto(archivoId: string): Promise<Blob> {
  const r = await urlAdjunto(archivoId).catch(
    siFallaLaAccion(() => ({ ok: false as const, error: NO_ABRE })),
  );
  if (!r.ok) throw new Error(r.error);
  // Nunca de caché: la URL vence en 60 s y el archivo es clínico.
  const resp = await fetch(r.valor.url, { cache: "no-store" });
  if (!resp.ok) throw new Error(String(resp.status));
  return resp.blob();
}

const dibujar = (blob: Blob, mime: string, ppp: number) =>
  mime === "application/pdf" ? primeraHoja(blob, ppp) : Promise.resolve(URL.createObjectURL(blob));

// ── El almacén de una hoja de fotos ─────────────────────────────────────────────
interface Almacen {
  blob: (archivoId: string) => Promise<Blob>;
  imagen: (a: Pick<Adjunto, "archivo_id" | "mime">, ppp: number) => Promise<string>;
  /** ¿Ya se abrió (o se está abriendo)? Para no abrir de más al deslizar. */
  abierto: (archivoId: string) => boolean;
  liberar: () => void;
}

function crearAlmacen(): Almacen {
  const blobs = new Map<string, Promise<Blob>>();
  const imagenes = new Map<string, Promise<string>>();
  const urls: string[] = [];
  return {
    blob(id) {
      let p = blobs.get(id);
      if (!p) {
        p = bajarAdjunto(id);
        // Si falla, se puede reintentar con otro toque.
        p.catch(() => blobs.delete(id));
        blobs.set(id, p);
      }
      return p;
    },
    imagen(a, ppp) {
      // Una imagen se dibuja a lo mucho en dos tamaños: miniatura y grande.
      const clave = `${a.archivo_id}:${a.mime === "application/pdf" ? (ppp > 96 ? "g" : "m") : "i"}`;
      let p = imagenes.get(clave);
      if (!p) {
        p = this.blob(a.archivo_id).then((b) => dibujar(b, a.mime, ppp > 96 ? 160 : 96));
        p.then(
          (u) => urls.push(u),
          () => imagenes.delete(clave),
        );
        imagenes.set(clave, p);
      }
      return p;
    },
    abierto: (id) => blobs.has(id),
    liberar() {
      for (const u of urls.splice(0)) URL.revokeObjectURL(u);
      blobs.clear();
      imagenes.clear();
    },
  };
}

const ContextoAlmacen = createContext<Almacen | null>(null);

/**
 * Comparten lo abierto las hojas de fotos que viven dentro. Con `activo` en falso (todo cerrado)
 * se libera la memoria; la siguiente apertura vuelve a pedir su URL firmada.
 */
export function ProveedorImagenes({ activo, children }: { activo: boolean; children: ReactNode }) {
  const [almacen, setAlmacen] = useState<Almacen>(crearAlmacen);
  const [antes, setAntes] = useState(activo);
  if (antes !== activo) {
    setAntes(activo);
    if (!activo) setAlmacen(crearAlmacen());
  }
  useEffect(() => () => almacen.liberar(), [almacen]);
  return <ContextoAlmacen.Provider value={almacen}>{children}</ContextoAlmacen.Provider>;
}

/** ¿Ya está abierto en la hoja? (sin proveedor, nunca). */
export function useYaAbierto(): (archivoId: string) => boolean {
  const almacen = useContext(ContextoAlmacen);
  return useMemo(() => (id: string) => almacen?.abierto(id) ?? false, [almacen]);
}

/**
 * La imagen de un adjunto, pedida solo cuando `activo`. Con proveedor, la comparte; sin él, la
 * abre por su cuenta y la libera al desmontar.
 */
export function useImagen(
  adjunto: Pick<Adjunto, "archivo_id" | "mime"> | null,
  activo: boolean,
  ppp: number,
  intento = 0,
): CargaImagen {
  const almacen = useContext(ContextoAlmacen);
  const [carga, setCarga] = useState<CargaImagen>(null);
  const id = adjunto?.archivo_id ?? null;
  const mime = adjunto?.mime ?? "";
  useEffect(() => {
    if (!activo || !id) return;
    let vigente = true;
    let local: string | null = null;
    const pedir = almacen
      ? almacen.imagen({ archivo_id: id, mime }, ppp)
      : bajarAdjunto(id).then((b) => dibujar(b, mime, ppp));
    pedir.then(
      (u) => {
        if (!almacen) local = u;
        if (vigente) setCarga({ url: u });
        else if (!almacen) URL.revokeObjectURL(u);
      },
      () => {
        if (vigente) setCarga({ error: NO_ABRE });
      },
    );
    return () => {
      vigente = false;
      if (local) URL.revokeObjectURL(local);
      setCarga(null);
    };
  }, [almacen, id, mime, activo, ppp, intento]);
  return carga;
}

/** El blob del archivo (para compartir o descargar lo que ya se ve, sin abrirlo otra vez). */
export function useBlobDe(archivoId: string | null, activo: boolean): Blob | null {
  const almacen = useContext(ContextoAlmacen);
  const [blob, setBlob] = useState<{ id: string; b: Blob } | null>(null);
  useEffect(() => {
    if (!archivoId || !activo) return;
    let vigente = true;
    (almacen ? almacen.blob(archivoId) : bajarAdjunto(archivoId)).then(
      (b) => vigente && setBlob({ id: archivoId, b }),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [almacen, archivoId, activo]);
  return blob && blob.id === archivoId ? blob.b : null;
}

/** ¿Ya se ve en pantalla? (una vez visto, se queda). `raiz`: el contenedor que desplaza. */
export function useVisible<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  // Sin IntersectionObserver (navegadores viejos), se carga de una vez.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const o = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) {
        setVisible(true);
        o.disconnect();
      }
    });
    o.observe(el);
    return () => o.disconnect();
  }, [visible]);
  return [ref, visible];
}
