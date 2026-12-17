"use server";

import { refresh } from "next/cache";
import {
  OPCIONES_ANIO,
  type DatosSolicitud,
  type OpcionAnio,
  type ResultadoRegistro,
} from "@/lib/acceso/registro";
import {
  registrarSolicitud,
  retirarSolicitud as retirar,
} from "@/lib/servidor/privilegiado/registro";

/**
 * Acciones del formulario público del enlace (/registro). Todo lo que usa la clave de servicio
 * está en privilegiado/registro.ts, que primero canjea el código que este teléfono recuerda. Aquí
 * solo se limpia lo que llega del navegador.
 */

export async function enviarSolicitud(
  nombre: string,
  categoria: string,
  anio: string | null,
  pin: string,
): Promise<ResultadoRegistro> {
  const datos: DatosSolicitud = {
    nombre: String(nombre ?? "").slice(0, 220),
    categoria: categoria === "residente" || categoria === "medico_base" ? categoria : null,
    anio: OPCIONES_ANIO.includes(anio as OpcionAnio) ? (anio as OpcionAnio) : null,
  };
  try {
    const r = await registrarSolicitud(datos, String(pin ?? ""));
    return r;
  } catch {
    return "error";
  }
}

export async function retirarMiSolicitud(): Promise<boolean> {
  const ok = await retirar().catch(() => false);
  if (ok) refresh();
  return ok;
}
