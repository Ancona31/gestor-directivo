"use server";

import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Acciones del acceso del personal que la base verifica por sí sola (PIN con bcrypt e intentos,
 * bloqueo, cerrar un dispositivo propio): corren con la sesión del dispositivo, sin la clave de
 * servicio. La base nunca dice si un PIN "ya existe" ni guarda el PIN en claro.
 */

export type ResultadoPin = "ok" | "incorrecto" | "bloqueado" | "sin_pin" | "error";

const MENSAJES: Record<Exclude<ResultadoPin, "ok">, string> = {
  incorrecto: "PIN incorrecto.",
  bloqueado:
    "Demasiados intentos: ese nombre quedó bloqueado 10 minutos en este equipo. Tu jefe puede desbloquearlo.",
  sin_pin:
    "Aún no tienes PIN. Créalo en tu teléfono: Mi acceso › Crear mi PIN. Después vuelve a intentarlo.",
  error: "No se pudo comprobar. Vuelve a intentarlo.",
};

export async function mensajePin(r: Exclude<ResultadoPin, "ok">) {
  return MENSAJES[r];
}

function comoResultado(valor: unknown): ResultadoPin {
  return valor === "ok" || valor === "incorrecto" || valor === "bloqueado" || valor === "sin_pin"
    ? valor
    : "error";
}

/** Crear o cambiar el PIN personal (solo desde el dispositivo propio desbloqueado). */
export async function definirPin(
  pin: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "El PIN son 4 números." };
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_definir_pin", { pin });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "42501"
          ? "El PIN se crea desde tu propio teléfono, desbloqueado."
          : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
  return { ok: true };
}

/** Desbloquear el dispositivo personal con el PIN (solo si no tiene huella registrada). */
export async function desbloquearConPin(pin: string): Promise<ResultadoPin> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_desbloquear_con_pin", { pin });
  return error ? "error" : comoResultado(data);
}

/** Computadora del piso: nombre + PIN. */
export async function desbloquearPiso(personaId: string, pin: string): Promise<ResultadoPin> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_desbloquear_piso", { persona: personaId, pin });
  return error ? "error" : comoResultado(data);
}

/** "Bloquear" en el teléfono y "Terminar" en la computadora del piso. */
export async function bloquearAhora(): Promise<void> {
  const cliente = await clienteServidor();
  await cliente.schema("app").rpc("fn_bloquear_ahora");
}

/** "¿No fuiste tú? Cerrar ese dispositivo" (solo uno de los propios). */
export async function cerrarMiDispositivo(
  sesionId: string,
  avisoId?: string,
): Promise<{ ok: boolean }> {
  const cliente = await clienteServidor();
  const { data } = await cliente
    .schema("app")
    .rpc("fn_cerrar_mi_dispositivo", { sesion: sesionId });
  if (avisoId) {
    await cliente
      .from("notificaciones")
      .update({ leida_en: new Date().toISOString() })
      .eq("id", avisoId);
  }
  return { ok: data === true };
}

/** Marcar un aviso propio como leído ("Fui yo"). */
export async function marcarAvisoLeido(avisoId: string): Promise<void> {
  const cliente = await clienteServidor();
  await cliente
    .from("notificaciones")
    .update({ leida_en: new Date().toISOString() })
    .eq("id", avisoId);
}
