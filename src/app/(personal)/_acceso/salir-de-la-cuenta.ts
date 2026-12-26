import { unstable_rethrow } from "next/navigation";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/rutas-acceso";
import { dejarPestana } from "@/lib/navegacion/pestana";
import { salirJefe } from "@/lib/servidor/jefatura";

/** El jefe (o el moderador) sale de su cuenta: la pestaña se vacía y carga la entrada completa. */
export async function salirDeLaCuenta(): Promise<void> {
  try {
    await salirJefe();
  } catch (e) {
    // Salir bien llega como una redirección; cualquier otra cosa es una falla y la atiende quien llama.
    try {
      unstable_rethrow(e);
    } catch {
      return dejarPestana(RUTA_ENTRAR_JEFE);
    }
    throw e;
  }
  dejarPestana(RUTA_ENTRAR_JEFE);
}
