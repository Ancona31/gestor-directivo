/*
 * Service worker MÍNIMO de Gestor Directivo.
 * - Hace instalable la PWA.
 * - Si una navegación falla por falta de red, muestra /sin-conexion.html.
 * PROHIBIDO por decisión del proyecto: cachear respuestas de la API, páginas con
 * datos o cualquier dato de pacientes, incluidos los archivos de Storage (fotos de
 * cartillas, hojas de consumo, PDFs: van por URL firmada de corta vida y este service
 * worker no los toca, ni los de otro origen). Lo único guardado es la página estática
 * de "sin conexión" (sin datos) y los archivos ESTÁTICOS del lector de cartilla local
 * (/ocr/<versión>/: worker, núcleo WebAssembly y modelo de idioma de Tesseract; ~3.6 MB que
 * no cambian dentro de una versión). Nunca fotos ni resultados de lectura: esos no pasan por
 * la red. No hay captura sin conexión.
 */
const CACHE = "gestor-sin-conexion-v1";
const CACHE_OCR = "gestor-ocr-v1";
const RE_OCR =
  /^\/ocr\/([^/]+)\/(worker\.min\.js|nucleo\/[\w.-]+\.wasm\.js|idioma\/[\w.-]+\.traineddata\.gz)$/;
const PAGINA_SIN_CONEXION = "/sin-conexion.html";

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(PAGINA_SIN_CONEXION, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres.filter((n) => n !== CACHE && n !== CACHE_OCR).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Archivos del OCR: primero la caché; si no está, red y se guarda. Borra otras versiones. */
async function archivoOcr(request, version) {
  const cache = await caches.open(CACHE_OCR);
  const guardada = await cache.match(request);
  if (guardada) return guardada;
  const respuesta = await fetch(request);
  if (respuesta.ok && respuesta.type === "basic") {
    await cache.put(request, respuesta.clone());
    for (const vieja of await cache.keys()) {
      if (!new URL(vieja.url).pathname.startsWith(`/ocr/${version}/`)) await cache.delete(vieja);
    }
  }
  return respuesta;
}

self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  const ocr =
    evento.request.method === "GET" && url.origin === self.location.origin
      ? RE_OCR.exec(url.pathname)
      : null;
  if (ocr) {
    evento.respondWith(archivoOcr(evento.request, ocr[1]));
    return;
  }
  // Solo navegaciones de página; todo lo demás (API, datos, recursos) va directo a la red.
  if (evento.request.mode !== "navigate") return;
  evento.respondWith(
    fetch(evento.request).catch(() =>
      caches
        .match(PAGINA_SIN_CONEXION)
        .then((r) => r || new Response("Sin conexión", { status: 503 })),
    ),
  );
});
