import { clientePrivilegiado } from "./cliente";
import { aBytea } from "./credenciales";

/**
 * Recuperación de emergencia del jefe titular (0091) con la clave de servicio. Solo la llama la
 * acción de /recuperar-jefe DESPUÉS de comprobar RECUPERACION_CODIGO y el freno de intentos.
 * Recibe la huella SHA-256 del código, nunca el código. Los errores no llevan datos.
 */

export async function recuperacionDisponible(huella: Uint8Array): Promise<boolean> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("recuperacion_disponible", { p_codigo_hash: aBytea(huella) });
  if (error) throw new Error("recuperacion_disponible falló");
  return data === true;
}

/**
 * Consume el código (un solo uso), revoca las passkeys del titular y anula sus segundos factores
 * (la base), y le pone la contraseña nueva (Auth). Si el correo no es del titular, falla sin
 * gastar el código.
 */
export async function recuperarJefe(
  huella: Uint8Array,
  correo: string,
  contrasena: string,
): Promise<void> {
  const privilegiado = clientePrivilegiado();
  const { data: usuario, error } = await privilegiado
    .schema("app")
    .rpc("recuperar_jefe", { p_codigo_hash: aBytea(huella), p_correo: correo });
  if (error || !usuario) throw new Error("recuperar_jefe falló");
  const { error: errorClave } = await privilegiado.auth.admin.updateUserById(usuario, {
    password: contrasena,
  });
  if (errorClave) throw new Error("restablecer contraseña falló");
}
