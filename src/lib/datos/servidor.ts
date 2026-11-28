import { cookies } from "next/headers";
import { clienteConCookies } from "./cookies";

/**
 * Cliente de Supabase para Server Components, Server Functions y Route Handlers.
 * Actúa como el usuario de la sesión (RLS aplica). Desde un Server Component no se
 * pueden escribir cookies; ahí el refresco de la sesión lo hace `src/proxy.ts`.
 */
export async function clienteServidor() {
  const almacen = await cookies();
  return clienteConCookies({
    leer: () => almacen.getAll(),
    escribir: (porEscribir) => {
      try {
        for (const { name, value, options } of porEscribir) almacen.set(name, value, options);
      } catch {
        // Server Component: no se pueden escribir cookies; el proxy ya refrescó la sesión.
      }
    },
  });
}
