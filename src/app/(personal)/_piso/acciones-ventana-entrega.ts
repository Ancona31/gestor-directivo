"use server";

import { SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { leerGuardiaYVentana } from "@/lib/datos/guardias";
import type { VentanaEntrega } from "@/lib/dominio/entrega";

/**
 * La ventana del acceso a la entrega de guardia (de las 05:00 a la hora de corte del servicio)
 * para las pantallas que no la leyeron (barra lateral, «Más»). Con la sesión de quien mira: la
 * base decide el servicio y su zona. Sin sesión o sin lectura, null (el acceso no se muestra).
 */
export async function leerVentanaEntregaAccion(): Promise<VentanaEntrega | null> {
  const s = await capturaVigente();
  if (!s || s === SIN_COMPROBAR) return null;
  return (await leerGuardiaYVentana(s.cliente).catch(() => null))?.ventana ?? null;
}
