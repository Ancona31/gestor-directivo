"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ipDeCabeceras } from "@/lib/acceso/canje";
import { cuentasSinRespuesta } from "@/lib/acceso/sin-comprobar";
import { pasoPendiente } from "@/lib/datos/acceso";
import { clienteServidor } from "@/lib/datos/servidor";
import { COOKIE_PERSONA } from "@/lib/navegacion/pestana";
import { origenPublico } from "@/lib/servidor/origen";
import { claveDeIntento, registrarIntento } from "@/lib/servidor/privilegiado/acceso";

/**
 * Recuperación de la contraseña del jefe por correo (diseñada, APAGADA): se enciende con
 * RECUPERACION_POR_CORREO=1 cuando exista el dominio de envío configurado en Supabase Auth.
 * Mientras tanto, el procedimiento alterno es el enlace de restablecimiento del operador
 * (scripts/instalar-cuenta.mjs). Recuperar la contraseña NO quita el segundo factor: después
 * se sigue pidiendo la huella o cara.
 */
export async function recuperacionActiva(): Promise<boolean> {
  return process.env.RECUPERACION_POR_CORREO === "1";
}

export interface EstadoRecuperacion {
  enviado: boolean;
  error: string | null;
}

export async function pedirRecuperacion(
  _previo: EstadoRecuperacion,
  datos: FormData,
): Promise<EstadoRecuperacion> {
  if (!(await recuperacionActiva()))
    return { enviado: false, error: "La recuperación por correo no está activa." };
  const correo = String(datos.get("correo") ?? "").trim();
  if (!correo) return { enviado: false, error: "Escribe tu correo." };
  const cabeceras = await headers();
  const permitido = await registrarIntento(
    claveDeIntento("recuperar_jefe", ipDeCabeceras(cabeceras)),
    5,
    60 * 60,
  ).catch(() => false);
  // Misma respuesta exista o no la cuenta (no se revela quién tiene cuenta).
  if (permitido) {
    const cliente = await clienteServidor();
    await cliente.auth
      .resetPasswordForEmail(correo, {
        redirectTo: `${origenPublico(cabeceras)}/entrar/recuperar/confirmar`,
      })
      .catch(() => undefined);
  }
  return { enviado: true, error: null };
}

export interface EstadoNuevaContrasena {
  error: string | null;
}

/** Con la sesión de recuperación que abrió el enlace del correo: contraseña nueva. */
export async function guardarNuevaContrasena(
  _previo: EstadoNuevaContrasena,
  datos: FormData,
): Promise<EstadoNuevaContrasena> {
  if (!(await recuperacionActiva())) return { error: "La recuperación por correo no está activa." };
  const contrasena = String(datos.get("contrasena") ?? "");
  if (contrasena.length < 10) return { error: "La contraseña debe tener al menos 10 caracteres." };
  if (contrasena !== String(datos.get("otra_vez") ?? ""))
    return { error: "Las dos contraseñas no coinciden." };
  const cliente = await clienteServidor();
  const { error } = await cliente.auth.updateUser({ password: contrasena });
  if (error) {
    if (cuentasSinRespuesta(error) || error.status === 429)
      return { error: "No se pudo guardar. Vuelve a intentarlo." };
    if (error.code === "weak_password" || error.code === "same_password")
      return { error: "Esa contraseña no se puede usar. Elige otra." };
    return { error: "El enlace del correo ya no sirve. Pide otro." };
  }
  // Entró otra persona: quién, lo anota la pantalla que sigue (proxy).
  (await cookies()).delete(COOKIE_PERSONA);
  redirect((await pasoPendiente(cliente)) ?? "/jefatura");
}
