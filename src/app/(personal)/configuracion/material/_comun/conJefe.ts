import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { comprobarJefe, type Resultado, type Salida } from "@/lib/datos/jefatura/comun";
import { SIN_SESION } from "@/lib/datos/material/comun";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Lo único que hace una acción de Material: exige la sesión del jefe (o su suplente vigente), llama
 * al caso de uso de `@/lib/datos/material` y refresca cuando el caso lo pide.
 */
export async function conJefe<T>(
  caso: (cliente: ClienteSupabase) => Promise<Salida<T>>,
): Promise<Resultado<T>> {
  const s = await comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  const r = await caso(s.cliente);
  if (r.refrescar) refresh();
  return r.resultado;
}
