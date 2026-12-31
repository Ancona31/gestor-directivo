import { readFileSync } from "node:fs";
import { expect, type Page, type Request, type Response } from "@playwright/test";

/** ¿Es la llamada a una acción del servidor (POST con su identificador)? */
export const esAccion = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

/** Los ids de esas acciones en la app compilada, que es la que se prueba: van en la cabecera `next-action`. */
export function idsDeAcciones(nombres: readonly string[]): ReadonlySet<string> {
  const { node } = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  ) as { node: Record<string, { exportedName?: string }> };
  const ids = nombres.map((nombre) => {
    const id = Object.keys(node).find((k) => node[k].exportedName === nombre);
    if (!id)
      throw new Error(`No está la acción «${nombre}» en la app compilada: ¿cambió de nombre?`);
    return id;
  });
  return new Set(ids);
}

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

/** ¿Es la relectura de `ruta` por `router.refresh()`, y no lo que Next adelanta de un enlace? */
export const esRelectura = (r: Request, ruta: string) =>
  r.method() === "GET" &&
  new URL(r.url()).pathname === ruta &&
  !!r.headers()["rsc"] &&
  !r.headers()["next-router-prefetch"];

/**
 * Sigue desde ahora las peticiones que cumplan `cual`. Lo que devuelve espera a que haya contestado
 * al menos una y no quede ninguna en camino. Con los eventos y no con `response().finished()`: el
 * Chromium del CI a veces da por cancelada, ya con todo su contenido, una petición que contestó, y
 * entonces ese no termina nunca. Que terminen no dice que se pintó: eso se comprueba en la pantalla.
 */
export function seguirPeticiones(page: Page, cual: (r: Request) => boolean) {
  const enCamino = new Set<Request>();
  let contestadas = 0;
  const empieza = (r: Request) => void (cual(r) && enCamino.add(r));
  const contesta = (r: Response) => void (enCamino.has(r.request()) && contestadas++);
  const acaba = (r: Request) => void enCamino.delete(r);
  page.on("request", empieza);
  page.on("response", contesta);
  page.on("requestfinished", acaba);
  page.on("requestfailed", acaba);
  return async (timeout = 20_000) => {
    await expect
      .poll(() => (contestadas ? `${enCamino.size} en camino` : "ninguna contestó"), { timeout })
      .toBe("0 en camino");
    page.off("request", empieza);
    page.off("response", contesta);
    page.off("requestfinished", acaba);
    page.off("requestfailed", acaba);
  };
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

/**
 * La lista se queda como está hasta soltarla: cada acción contesta lo suyo sin la pantalla releída que viene con ella
 * (`t`), y nada llega en vivo. Así pasa un momento con la red lenta. `sinId`: la base no dijo cuál quedó abierto.
 */
export async function conLaListaDeAntes(page: Page, sinId = false) {
  let soltar = () => {};
  const suelta = new Promise<void>((ok) => (soltar = ok));
  let detenida = true;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!detenida) return ruta.fallback();
    if (r.method() === "GET" && r.headers()["rsc"]) {
      await suelta;
      return ruta.fallback();
    }
    if (!esAccion(r)) return ruta.fallback();
    const respuesta = await ruta.fetch().catch(() => null);
    if (!respuesta) return ruta.abort().catch(() => {});
    const headers = respuesta.headers();
    delete headers["x-action-revalidated"];
    // Lo que contesta cuando la prueba ya cerró su página no se lee.
    const texto = await respuesta.text().catch(() => null);
    if (texto === null) return ruta.abort().catch(() => {});
    const body = texto.replace(/^0:(\{.*\})$/m, (_, fila: string) => {
      return `0:${JSON.stringify({ ...JSON.parse(fila), t: undefined })}`;
    });
    return ruta.fulfill({
      status: respuesta.status(),
      headers,
      body: sinId ? body.replace(/"pendienteId":"[^"]+"/g, '"pendienteId":null') : body,
    });
  });
  return () => {
    detenida = false;
    soltar();
  };
}

export const sinEnVivo = (page: Page) =>
  page.context().routeWebSocket(/\/realtime\//, () => undefined);
