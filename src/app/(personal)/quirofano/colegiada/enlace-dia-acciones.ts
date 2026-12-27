"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { origenPublico } from "@/lib/servidor/origen";
import { enlaceDelDiaDelModerador } from "@/lib/servidor/quirofano/programacion-publica";

/**
 * Las direcciones públicas fijas, la de la programación (1394) y la de la colegiada (1489): mirar, compartir,
 * encender, cambiar y apagar. Solo toma el cliente de la sesión; que sea moderador y de qué hospital lo decide la base. No manda nada a nadie.
 */
export async function enlaceDelDiaAccion(d: Parameters<typeof enlaceDelDiaDelModerador>[1]) {
  return enlaceDelDiaDelModerador(await clienteServidor(), d, origenPublico(await headers()));
}
