import { headers } from "next/headers";
import type { LoAnunciado } from "@/componentes/navegacion/estado-del-marco";
import { fechaDelEncabezado } from "@/lib/acceso/cuando";
import { leerGuardiaYVentana } from "@/lib/datos/guardias";
import { leerNombreDelServicio } from "@/lib/datos/jefatura/lecturas";
import { CABECERA_ZONA } from "@/lib/datos/sesion";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";

/**
 * Quién mira, para las barras del layout. La misma lectura de la pantalla (una por petición). El layout
 * no se vuelve a pedir al navegar: se lee al abrir la app y al refrescar.
 *
 * null: no hay barras que pintar (sin sesión, bloqueada, sin nombre elegido) o no se pudo leer. Aquí no
 * se manda a nadie a otro lado: eso lo decide cada pantalla.
 */
export async function leerMarco(): Promise<LoAnunciado | null> {
  // Fuera del intento: así Next sabe que esta parte es de cada petición.
  const zona = (await headers()).get(CABECERA_ZONA);
  if (!zona) return null;
  try {
    const { cliente, captura } = await capturaDeLaPeticion();
    const [persona, servicio, ventana] = await Promise.all([
      leerQuien(),
      leerNombreDelServicio(cliente, captura.servicioId),
      // Con la barra, no después: la entrega apareciendo sola movía lo de abajo. Sin ella, la pide la barra.
      leerGuardiaYVentana(cliente).then(
        (g) => g?.ventana ?? null,
        () => undefined,
      ),
    ]);
    return {
      persona,
      servicio,
      fecha: persona.esJefe ? fechaDelEncabezado(new Date(), zona) : undefined,
      entrega: ventana === undefined ? undefined : { ventana, leida: new Date().toISOString() },
    };
  } catch {
    return null;
  }
}
