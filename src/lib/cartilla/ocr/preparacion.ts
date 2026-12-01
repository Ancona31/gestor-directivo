/**
 * Preparación del lector local con progreso REAL de descarga. La primera vez el teléfono baja el
 * motor de OCR (archivos estáticos de este mismo sitio, nunca de un CDN); aquí se descargan con
 * fetch + streams contando bytes, se guardan en la caché del service worker (la misma que usa
 * public/sw.js) y se entregan al motor. Las veces siguientes salen de la caché y no se anuncia
 * ninguna "descarga" (no hay pantalla de carga falsa).
 *
 * El avance mostrado (avanzarPorcentaje) usa los bytes reales; después de la descarga, mientras
 * el motor arranca (compilar WebAssembly, cargar el modelo), avanza estimado sin pasar de 95 % y
 * solo llega a 100 % cuando el motor está listo de verdad.
 *
 * Solo navegador.
 */

/** Nombre de la caché de los estáticos del OCR (igual que en public/sw.js). */
export const CACHE_OCR = "gestor-ocr-v1";
/** Parte de la barra que corresponde a la descarga; el resto, a arrancar el motor. */
export const PESO_DESCARGA = 0.85;
/** Tope del avance estimado: no se llega a 100 % hasta que de verdad está listo. */
export const TOPE_ESTIMADO = 95;
/**
 * Sin ningún avance real (bytes descargados o el motor listo) durante este tiempo, la preparación
 * se da por fallida: «No se pudo descargar el lector» con «Reintentar», y siempre se puede escribir
 * a mano (decisión del dueño, 1 dic). Sin tope, una respuesta atorada dejaba la pantalla de
 * configuración indefinidamente.
 */
export const TOPE_SIN_AVANCE_MS = 60_000;

export interface ArchivoOcr {
  /** Ruta en este sitio (/ocr/…). */
  ruta: string;
  /** Tamaño sin comprimir (del manifiesto): lo que se cuenta al leer el cuerpo. */
  bytes: number;
}

export type EstadoPreparacion =
  | { fase: "inactiva" }
  | {
      fase: "preparando";
      /** 0–1, real: bytes descargados (ponderados) y luego el arranque. */
      fraccion: number;
      /** Hay que bajar algo de la red (si todo estaba en caché, false: no se anuncia). */
      descargando: boolean;
    }
  | { fase: "lista" }
  | { fase: "error"; mensaje: string };

type Oyente = (e: EstadoPreparacion) => void;

/**
 * Preparación única de un motor (por pestaña). `obtener()` la empieza si no ha empezado y
 * devuelve el motor listo; si falla, queda en "error" y el siguiente `obtener()` reintenta.
 */
export class Preparacion<T> {
  private estadoActual: EstadoPreparacion = { fase: "inactiva" };
  private oyentes = new Set<Oyente>();
  private promesa: Promise<T> | null = null;

  constructor(
    private readonly crear: (herramientas: {
      descargar: (archivos: ArchivoOcr[]) => Promise<ArrayBuffer[]>;
    }) => Promise<T>,
    private readonly topeSinAvanceMs = TOPE_SIN_AVANCE_MS,
  ) {}

  get estado(): EstadoPreparacion {
    return this.estadoActual;
  }

  suscribir(oyente: Oyente): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  private fijar(e: EstadoPreparacion) {
    this.estadoActual = e;
    for (const o of this.oyentes) o(e);
  }

  obtener(): Promise<T> {
    if (this.promesa) return this.promesa;
    this.fijar({ fase: "preparando", fraccion: 0, descargando: false });
    // Vigía: cada avance real lo reinicia; sin avance en `topeSinAvanceMs`, la preparación falla
    // (lo que siga llegando de este intento se ignora: «Reintentar» empieza otro).
    let ultimoAvance = Date.now();
    let vigente = true;
    let vigia: ReturnType<typeof setInterval> | undefined;
    const sinAvance = new Promise<never>((_, rechazar) => {
      vigia = setInterval(
        () => {
          if (Date.now() - ultimoAvance >= this.topeSinAvanceMs)
            rechazar(new Error("El lector no avanzó: tiempo agotado"));
        },
        Math.min(1_000, this.topeSinAvanceMs),
      );
    });
    const intento = this.crear({
      descargar: (archivos) =>
        descargarConProgreso(archivos, (fraccion, descargando) => {
          ultimoAvance = Date.now();
          if (vigente)
            this.fijar({ fase: "preparando", fraccion: fraccion * PESO_DESCARGA, descargando });
        }),
    });
    intento.catch(() => undefined);
    const promesa: Promise<T> = Promise.race([intento, sinAvance]).finally(() =>
      clearInterval(vigia),
    );
    this.promesa = promesa.then(
      (motor) => {
        this.fijar({ fase: "lista" });
        return motor;
      },
      (e: unknown) => {
        vigente = false;
        this.promesa = null;
        this.fijar({
          fase: "error",
          mensaje: "No se pudo descargar el lector. Revisa la conexión e intenta otra vez.",
        });
        throw e;
      },
    );
    // Quien solo precarga no espera el resultado: el error queda en el estado.
    this.promesa.catch(() => undefined);
    return this.promesa;
  }
}

async function abrirCache(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(CACHE_OCR);
  } catch {
    return null;
  }
}

/**
 * Descarga los archivos contando bytes. Lo que ya está en la caché no se baja (y no cuenta como
 * descarga); lo que se baja se guarda en la caché para la próxima vez.
 */
export async function descargarConProgreso(
  archivos: ArchivoOcr[],
  alAvanzar: (fraccion: number, descargando: boolean) => void,
): Promise<ArrayBuffer[]> {
  const cache = await abrirCache();
  const total = archivos.reduce((s, a) => s + a.bytes, 0) || 1;
  let leidos = 0;
  const enCache = await Promise.all(
    archivos.map(async (a) =>
      cache ? await cache.match(a.ruta).catch(() => undefined) : undefined,
    ),
  );
  const descargando = enCache.some((r) => !r);
  alAvanzar(0, descargando);

  const resultados: ArrayBuffer[] = [];
  for (let i = 0; i < archivos.length; i++) {
    const a = archivos[i];
    const guardada = enCache[i];
    if (guardada) {
      resultados.push(await guardada.arrayBuffer());
      leidos += a.bytes;
      alAvanzar(Math.min(1, leidos / total), descargando);
      continue;
    }
    const respuesta = await fetch(a.ruta, { cache: "no-cache" });
    if (!respuesta.ok || !respuesta.body) throw new Error(`Descarga fallida: ${a.ruta}`);
    const lector = respuesta.body.getReader();
    const partes: Uint8Array[] = [];
    let propios = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      partes.push(value);
      propios += value.length;
      // Nunca más de lo que dice el manifiesto por archivo (la barra no se adelanta).
      alAvanzar(Math.min(1, (leidos + Math.min(propios, a.bytes)) / total), descargando);
    }
    leidos += a.bytes;
    const blob = new Blob(partes as BlobPart[], {
      type: respuesta.headers.get("Content-Type") ?? "application/octet-stream",
    });
    await cache
      ?.put(
        a.ruta,
        new Response(blob, {
          headers: { "Content-Type": blob.type, "Content-Length": `${blob.size}` },
        }),
      )
      .catch(() => undefined);
    resultados.push(await blob.arrayBuffer());
  }
  alAvanzar(1, descargando);
  return resultados;
}

/** Manifiesto de archivos (lo escribe scripts/copiar-ocr.mjs). */
export interface ManifiestoOcr {
  version: string;
  archivos: Record<string, number>;
}

export async function leerManifiesto(): Promise<ManifiestoOcr> {
  const r = await fetch("/ocr/manifiesto.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("Sin manifiesto del OCR");
  const m = (await r.json()) as ManifiestoOcr;
  // Lo que quedó de versiones anteriores sale de la caché (no se acumulan megas viejos).
  const cache = await abrirCache();
  if (cache) {
    for (const viejo of await cache.keys().catch(() => [] as readonly Request[])) {
      if (!(new URL(viejo.url).pathname in m.archivos))
        await cache.delete(viejo).catch(() => false);
    }
  }
  return m;
}

/** ArchivoOcr de una ruta del manifiesto. */
export function archivo(m: ManifiestoOcr, ruta: string): ArchivoOcr {
  const bytes = m.archivos[ruta];
  if (!bytes) throw new Error(`Falta en el manifiesto: ${ruta}`);
  return { ruta, bytes };
}

/** ¿El navegador tiene WebAssembly SIMD? (misma prueba que wasm-feature-detect). */
export function tieneSimd(): boolean {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
        253, 15, 253, 98, 11,
      ]),
    );
  } catch {
    return false;
  }
}

/**
 * Siguiente porcentaje a mostrar (puro): nunca retrocede; sigue el avance real; si el real no se
 * mueve, avanza estimado para que nunca se quede quieto más de ~2 s (con `msQuieto`), sin pasar
 * de TOPE_ESTIMADO; 100 solo cuando está listo.
 */
export function avanzarPorcentaje(
  mostrado: number,
  fraccionReal: number,
  msQuieto: number,
  lista: boolean,
): number {
  if (lista) return 100;
  const real = Math.min(TOPE_ESTIMADO, Math.max(0, fraccionReal * 100));
  let siguiente = Math.max(mostrado, real);
  if (siguiente === mostrado && msQuieto >= 1500) {
    siguiente = Math.min(
      TOPE_ESTIMADO,
      mostrado + Math.max(0.5, (TOPE_ESTIMADO - mostrado) * 0.08),
    );
  }
  return Math.round(siguiente * 10) / 10;
}
