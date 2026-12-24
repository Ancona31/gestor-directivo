import { readFileSync } from "node:fs";
import type { Page, Request } from "@playwright/test";

/** ¿Es la llamada a una acción del servidor (POST con su identificador)? */
export const esAccion = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

/** Los identificadores de esa acción en la app compilada (los reparte Next al compilar). */
function identificadoresDe(accion: string): Set<string> {
  const { node } = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  ) as {
    node: Record<string, { exportedName?: string }>;
  };
  const ids = Object.keys(node).filter((id) => node[id].exportedName === accion);
  if (ids.length === 0)
    throw new Error(`No hay una acción del servidor «${accion}» en la compilación`);
  return new Set(ids);
}

/**
 * La siguiente llamada a `accion` (el nombre de su función en el servidor) SÍ llega y se cumple, pero
 * su respuesta se pierde (se cayó la señal entre medio). Devuelve con qué esperar a que pase. Las
 * demás siguen normales: las pantallas también mandan acciones por su cuenta (el en vivo, la ventana
 * de entrega), y perder una de esas no prueba nada de lo que se está guardando.
 */
export async function perderLaSiguienteRespuesta(
  page: Page,
  accion: string,
): Promise<{ ocurrio: Promise<void> }> {
  const ids = identificadoresDe(accion);
  let listo = () => {};
  const ocurrio = new Promise<void>((r) => (listo = r));
  let hecha = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (hecha || !esAccion(r) || !ids.has(r.headers()["next-action"])) return ruta.fallback();
    hecha = true;
    await ruta.fetch();
    await ruta.abort("connectionreset");
    listo();
  });
  return { ocurrio };
}
