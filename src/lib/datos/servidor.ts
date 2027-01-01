import { cookies, headers } from "next/headers";
import { personaDeLaPeticion } from "@/lib/navegacion/persona-de-la-peticion";
import { clienteConCookies } from "./cookies";

/**
 * Cliente de Supabase para Server Components, Server Functions y Route Handlers.
 * Actúa como el usuario de la sesión (RLS aplica) y reenvía el navegador y la IP del
 * dispositivo (x-dispositivo-*) para la bitácora. Desde un Server Component no se pueden
 * escribir cookies; ahí el refresco de la sesión lo hace `src/proxy.ts`.
 *
 * Al guardar lleva también de quién es la pantalla: si en el equipo ya está otra persona, la base no lo
 * guarda. `entrando`: la acción que justamente cambia a la persona (poner el PIN, elegir el nombre).
 */
export async function clienteServidor({ entrando = false } = {}) {
  const [almacen, peticion] = await Promise.all([cookies(), headers()]);
  return clienteConCookies(
    {
      leer: () => almacen.getAll(),
      escribir: (porEscribir) => {
        try {
          for (const { name, value, options } of porEscribir) almacen.set(name, value, options);
        } catch {
          // Server Component: no se pueden escribir cookies; el proxy ya refrescó la sesión.
        }
      },
    },
    peticion,
    entrando ? null : personaDeLaPeticion(peticion),
  );
}
