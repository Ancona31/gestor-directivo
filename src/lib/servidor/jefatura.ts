"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  destinoTrasEntrar,
  ipDeCabeceras,
  LIMITE_ENTRADA_JEFE,
  RUTA_ENTRAR_JEFE,
} from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente, sesionVigente } from "@/lib/datos/sesion";
import {
  claveDeIntento,
  registrarIntento,
  revocarSesion,
} from "@/lib/servidor/privilegiado/acceso";

/**
 * Acciones del servidor de la jefatura que necesitan la clave de servicio (freno de intentos y
 * revocar la sesión del dispositivo al entrar). Los enlaces personales van por src/lib/servidor/enlaces.ts, con la sesión del jefe. Cada una comprueba por su cuenta, con la sesión de quien llama, que es el jefe del
 * servicio; la clave de servicio solo se usa después y solo para su propio servicio.
 */

export interface EstadoEntrada {
  error: string | null;
  /** Se devuelve para que el formulario no lo borre tras un intento fallido. */
  correo?: string;
}

const ERROR_GENERICO = "El correo o la contraseña no son correctos.";

/** Entrada del jefe con correo y contraseña (Parte XI §11.2). Mismo error para todo fallo. */
export async function entrarComoJefe(
  _previo: EstadoEntrada,
  datos: FormData,
): Promise<EstadoEntrada> {
  const correo = String(datos.get("correo") ?? "").trim();
  const contrasena = String(datos.get("contrasena") ?? "");
  const siguiente = String(datos.get("siguiente") ?? "");
  if (!correo || !contrasena) return { error: "Escribe tu correo y tu contraseña.", correo };

  const ip = ipDeCabeceras(await headers());
  // El intento se cuenta antes de probar la contraseña, en su propia llamada.
  const permitido = await registrarIntento(
    claveDeIntento("entrar_jefe", ip),
    LIMITE_ENTRADA_JEFE.maximo,
    LIMITE_ENTRADA_JEFE.ventanaSegundos,
  ).catch(() => false);
  if (!permitido)
    return { error: "Demasiados intentos. Espera unos minutos y vuelve a probar.", correo };

  const cliente = await clienteServidor();
  // Si este navegador traía una sesión de dispositivo, se reemplaza y se revoca al entrar.
  const anterior = await sesionVigente(cliente).catch(() => null);

  const { error } = await cliente.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error) return { error: ERROR_GENERICO, correo };

  const jefe = await jefeVigente(cliente).catch(() => null);
  if (!jefe) {
    // Cuenta válida pero no es jefe activo de ningún servicio: misma respuesta.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    return { error: ERROR_GENERICO, correo };
  }
  if (anterior) await revocarSesion(anterior.id).catch(() => undefined);

  redirect(destinoTrasEntrar(siguiente));
}

/** Cierra la sesión del jefe en este navegador. */
export async function salirJefe(): Promise<void> {
  const cliente = await clienteServidor();
  await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
  redirect(RUTA_ENTRAR_JEFE);
}
