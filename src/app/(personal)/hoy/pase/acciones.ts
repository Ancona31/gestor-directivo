"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso, fallaCenso } from "@/lib/datos/censo";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import { anularVistoPase, marcarVistoPase, type VistoMarcado } from "@/lib/datos/pase";
import type { Resultado } from "../../_piso/acciones";

/**
 * Operaciones del pase de visita (0480). Corren con la sesión de quien toca; la base toma el
 * servicio de la sesión y busca al paciente dentro de él (nada de servicio ni unidad desde aquí).
 * No piden datos frescos: el visto se pinta al instante en la pantalla y la tarjeta avanza; los
 * datos nuevos llegan con la siguiente lectura (al volver a la pestaña o al navegar).
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

async function conSesion<T>(
  hacer: (cliente: ClienteDeCaptura) => Promise<T>,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: await hacer(s.cliente) };
  } catch (e) {
    if (e instanceof ErrorCenso) return fallaCenso(e);
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «Visto ›»: deja «Visto en pase de visita por… a tal hora». Repetirlo devuelve el mismo. */
export async function marcarVistoAccion(
  estanciaId: string,
  clave: string,
  aparato: "telefono" | "computadora" | null,
): Promise<Resultado<VistoMarcado>> {
  if (!UUID.test(estanciaId) || !UUID.test(clave))
    return { ok: false, error: "No se encontró al paciente." };
  return conSesion((c) =>
    marcarVistoPase(
      c,
      estanciaId,
      aparato === "telefono" || aparato === "computadora" ? aparato : null,
      clave,
    ),
  );
}

/** «Deshacer» del visto (lo anula; queda en la bitácora). */
export async function anularVistoAccion(vistoId: string): Promise<Resultado<null>> {
  if (!UUID.test(vistoId)) return { ok: false, error: "No se encontró el visto." };
  return conSesion(async (c) => {
    await anularVistoPase(c, vistoId);
    return null;
  });
}
