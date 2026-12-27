import { codigoDeSqlstate } from "@/lib/datos/errores";
import { clientePrivilegiado } from "./cliente";

/**
 * Primer arranque (0091) con la clave de servicio. Solo lo llama la acción de /instalar DESPUÉS
 * de comprobar el código de INSTALACION_CODIGO y el freno de intentos. Los errores nunca llevan
 * el correo, la contraseña ni el código.
 */

/** ¿Ya hay alguna cuenta ligada a personal? Entonces /instalar no existe (404). */
export async function hayCuentaLigada(): Promise<boolean> {
  const { data, error } = await clientePrivilegiado().schema("app").rpc("hay_cuenta_ligada");
  if (error) throw new Error("hay_cuenta_ligada falló");
  return data === true;
}

/**
 * Crea la cuenta de Auth YA CONFIRMADA (no depende del correo de "Confirm email") y, en una
 * transacción de la base, la unidad, el servicio y el jefe titular ligado a ella. Si la base lo
 * rechaza (otra instalación ganó, datos no válidos), la cuenta recién creada se elimina para no
 * dejar una cuenta huérfana en Auth. «rechazado»: Auth o la base no aceptaron los datos, sin decir
 * cuál ni por qué. «saturado»: el servicio de cuentas no admite más por ahora. Lanza si alguno falló.
 */
export async function crearPrimerArranque(d: {
  unidad: string;
  servicio: string;
  clave: string;
  jefe: string;
  correo: string;
  contrasena: string;
}): Promise<"ok" | "rechazado" | "saturado"> {
  const privilegiado = clientePrivilegiado();
  const { data: alta, error: errorAlta } = await privilegiado.auth.admin.createUser({
    email: d.correo,
    password: d.contrasena,
    email_confirm: true,
  });
  if (errorAlta?.status === 429) return "saturado";
  // Solo estos rechazan los datos; los demás (sin respuesta, clave del servidor) son del sistema.
  if (errorAlta && [400, 409, 422].includes(errorAlta.status ?? 0)) return "rechazado";
  if (errorAlta || !alta.user) throw new Error("crear la cuenta falló");
  const usuario = alta.user.id;
  const { data, error } = await privilegiado.schema("app").rpc("primer_arranque", {
    p_unidad: d.unidad,
    p_servicio: d.servicio,
    p_clave: d.clave,
    p_jefe: d.jefe,
    p_usuario: usuario,
  });
  if (error || !data) {
    // Si sí quedó instalado y solo se perdió la respuesta, la base no deja borrarla: está ligada al jefe.
    await privilegiado.auth.admin.deleteUser(usuario).catch(() => undefined);
    if (error && codigoDeSqlstate(error.code) !== "desconocido") return "rechazado";
    throw new Error("primer_arranque falló");
  }
  return "ok";
}
