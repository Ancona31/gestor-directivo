/*
 * Service worker MÍNIMO de Gestor Directivo.
 * - Hace instalable la PWA.
 * - Si una navegación falla por falta de red, muestra /sin-conexion.html.
 * PROHIBIDO por decisión del proyecto: cachear respuestas de la API, páginas con
 * datos o cualquier dato de pacientes, incluidos los archivos de Storage (fotos de
 * cartillas, hojas de consumo, PDFs: van por URL firmada de corta vida y este service
 * worker no los toca, ni los de otro origen). Lo único guardado es la página estática
 * de "sin conexión" (sin datos). No hay captura sin conexión.
 */
const CACHE = "gestor-sin-conexion-v1";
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
        Promise.all(nombres.filter((n) => n !== CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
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
