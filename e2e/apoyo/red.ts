import type { Page, Request } from "@playwright/test";

/** ¿Es la llamada a una acción del servidor (POST con su identificador)? */
export const esAccion = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

/**
 * La siguiente acción del servidor SÍ llega y se cumple, pero su respuesta se pierde (se cayó la
 * señal entre medio). Devuelve con qué esperar a que pase. Las demás siguen normales.
 */
export async function perderLaSiguienteRespuesta(page: Page): Promise<{ ocurrio: Promise<void> }> {
  let listo = () => {};
  const ocurrio = new Promise<void>((r) => (listo = r));
  let hecha = false;
  await page.route("**/*", async (ruta) => {
    if (hecha || !esAccion(ruta.request())) return ruta.fallback();
    hecha = true;
    await ruta.fetch();
    await ruta.abort("connectionreset");
    listo();
  });
  return { ocurrio };
}
