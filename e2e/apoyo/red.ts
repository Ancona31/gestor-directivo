import type { Page, Request, Response } from "@playwright/test";

/** ¿Es la llamada a una acción del servidor (POST con su identificador)? */
export const esAccion = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

/**
 * ¿Esta respuesta trae la página releída? Por `router.refresh()` (GET) o por una acción que la refresca
 * (`releerPantalla`, con la que Quirófano se pone al día): Next la marca con una cabecera.
 */
export function releeLaPagina(r: Response, ruta: string): boolean {
  if (new URL(r.url()).pathname !== ruta) return false;
  const h = r.request().headers();
  if (r.request().method() === "GET") return !!h["rsc"] && !h["next-router-prefetch"];
  return esAccion(r.request()) && Number(r.headers()["x-action-revalidated"] ?? 0) > 0;
}

/**
 * La siguiente acción del servidor que lleve `con` entre sus datos (así no se corta en su lugar una de
 * fondo) SÍ llega y se cumple, pero su respuesta se pierde (se cayó la
 * señal entre medio). Devuelve con qué esperar a que pase. Las demás siguen normales.
 */
export async function perderLaSiguienteRespuesta(
  page: Page,
  con: string,
): Promise<{ ocurrio: Promise<void> }> {
  let listo = () => {};
  const ocurrio = new Promise<void>((r) => (listo = r));
  let hecha = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (hecha || !esAccion(r) || !r.postData()?.includes(con)) return ruta.fallback();
    hecha = true;
    await ruta.fetch();
    await ruta.abort("connectionreset");
    listo();
  });
  return { ocurrio };
}

/** Demora cada viaje al servidor de la app (acciones y API), como una red de teléfono. */
export async function demorarViajes(page: Page, ms: number) {
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (esAccion(r) || new URL(r.url()).pathname.startsWith("/api/"))
      await new Promise((ok) => setTimeout(ok, ms));
    await ruta.fallback();
  });
}
