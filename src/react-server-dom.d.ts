/** Pieza interna de Next, sin tipos propios. Solo la usa `id-de-accion.ts`. */
declare module "next/dist/compiled/react-server-dom-turbopack/client" {
  export function encodeReply(valor: unknown): Promise<string | FormData>;
}
