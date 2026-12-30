"use server";

import { refresh } from "next/cache";
import {
  esGrado,
  type CategoriaSolicitud,
  type DatosSolicitud,
  type ResultadoRegistro,
} from "@/lib/acceso/registro";
import {
  registrarSolicitud,
  retirarSolicitud as retirar,
} from "@/lib/servidor/privilegiado/registro";

const CATEGORIAS: readonly CategoriaSolicitud[] = [
  "residente",
  "medico_base",
  "colegiada_medico",
  "colegiada_asistente",
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Acciones del formulario público del enlace (/registro). Todo lo que usa la clave de servicio
 * está en privilegiado/registro.ts, que primero canjea el código que este teléfono recuerda. Aquí
 * solo se limpia lo que llega del navegador.
 */

export async function pedirAcceso(
  enviado: DatosSolicitud,
  pin: string,
): Promise<ResultadoRegistro> {
  const { nombre, categoria, grado, rotante, servicioHospital, matricula } = enviado ?? {};
  const datos: DatosSolicitud = {
    nombre: String(nombre ?? "").slice(0, 220),
    categoria: CATEGORIAS.includes(categoria as CategoriaSolicitud)
      ? (categoria as CategoriaSolicitud)
      : null,
    grado: esGrado(grado) ? grado : null,
    rotante: rotante === true,
    matricula: String(matricula ?? "").slice(0, 40),
    // Un id de la lista cerrada; la base comprueba que es de la unidad del enlace.
    servicioHospital:
      typeof servicioHospital === "string" && UUID.test(servicioHospital) ? servicioHospital : null,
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
