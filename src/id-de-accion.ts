import { encodeReply } from "next/dist/compiled/react-server-dom-turbopack/client";

/**
 * El id con que Next manda una acción de servidor (la cabecera `next-action`). La referencia no lo
 * trae a la vista: se le pide a la misma pieza que arma el envío, que es interna de Next. Si un día
 * cambia, contesta null y solo se pierde el tope de las lecturas (e2e/guardado-sin-espera.spec.ts).
 */
export async function idDeAccion(accion: unknown): Promise<string | null> {
  const cuerpo = await encodeReply(accion).catch(() => null);
  if (!(cuerpo instanceof FormData)) return null;
  for (const parte of cuerpo.values()) {
    const v: unknown =
      typeof parte === "string" && parte.startsWith("{") ? JSON.parse(parte) : null;
    if (v && typeof v === "object" && "id" in v && typeof v.id === "string") return v.id;
  }
  return null;
}
