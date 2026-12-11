import { clientePrivilegiado } from "./cliente";

/**
 * Acceso con la clave de servicio para passkeys, cuentas del jefe e instalación (0081–0082).
 * Solo se llama DESPUÉS de que el servidor verificó lo que corresponde (la firma WebAuthn con
 * @simplewebauthn/server, o que quien pide es el jefe titular). Nunca recibe ni guarda datos
 * biométricos: solo la llave pública de la passkey y su contador.
 */

export type Proposito =
  | "registro_dispositivo"
  | "desbloqueo_dispositivo"
  | "registro_cuenta"
  | "verificacion_cuenta"
  // 0804: huella en un equipo nuevo (sin sesión) y «Olvidé mi PIN» en el propio teléfono.
  | "entrada_passkey"
  | "olvido_pin";

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`${que} falló: ${error?.message ?? "sin datos"}`);
}

/** bytea de PostgREST ("\\x…") ↔ bytes. */
export function aBytea(bytes: Uint8Array): string {
  return `\\x${Buffer.from(bytes).toString("hex")}`;
}
export function deBytea(valor: string): Uint8Array<ArrayBuffer> {
  const hex = valor.startsWith("\\x") ? valor.slice(2) : valor;
  return new Uint8Array(Buffer.from(hex, "hex"));
}

export async function guardarReto(sujeto: string, proposito: Proposito, reto: string) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("reto_crear", { sujeto, proposito, reto });
  if (error || !data) falla("reto_crear", error);
  return data;
}

/** El reto guardado, una sola vez; null si venció o ya se usó. */
export async function consumirReto(id: string, sujeto: string, proposito: Proposito) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("reto_consumir", { id, sujeto, proposito });
  if (error) falla("reto_consumir", error);
  return data ?? null;
}

export async function registrarPasskey(entrada: {
  credencial: string;
  sesion: string | null;
  usuario: string | null;
  llave: Uint8Array;
  contador: number;
  transportes: string[];
}) {
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc("passkey_registrar", {
      credencial: entrada.credencial,
      sesion: entrada.sesion as string,
      auth_user: entrada.usuario as string,
      llave: aBytea(entrada.llave),
      contador: entrada.contador,
      transportes: entrada.transportes,
    });
  if (error) falla("passkey_registrar", error);
}

export async function passkeysDe(sujeto: { sesion?: string; usuario?: string }) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("passkeys_de", {
      sesion: (sujeto.sesion ?? null) as string,
      auth_user: (sujeto.usuario ?? null) as string,
    });
  if (error) falla("passkeys_de", error);
  return (data ?? []).map((c) => ({
    id: c.id,
    llave: deBytea(c.llave_publica as unknown as string),
    contador: Number(c.contador),
    transportes: c.transportes ?? [],
  }));
}

/**
 * Tras verificar la firma: guarda el contador y desbloquea el dispositivo si la passkey es de su
 * persona (0804: la passkey es de la persona, no del equipo donde se registró).
 */
export async function passkeyUsadaEnDispositivo(
  credencial: string,
  sesion: string,
  contador: number,
) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("passkey_usada", { credencial, sesion, contador });
  if (error) falla("passkey_usada", error);
  return data === true;
}

/**
 * userHandle opaco de la persona de esa sesión personal vigente (32 bytes; lo crea la primera vez):
 * userID de las passkeys reconocibles (0804). La base exige la sesión personal desbloqueada.
 */
export async function manejadorWebauthn(sesion: string) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("manejador_webauthn", { p_sesion: sesion });
  if (error || !data) falla("manejador_webauthn", error);
  return deBytea(data as unknown as string);
}

/**
 * «Olvidé mi PIN» en el propio teléfono: tras verificar la firma, autoriza a ESA sesión a crear un
 * PIN nuevo durante 5 min (app.passkey_para_olvido). false si la passkey no es de su persona.
 */
export async function passkeyParaOlvido(credencial: string, sesion: string, contador: number) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("passkey_para_olvido", { credencial, sesion, contador });
  if (error) falla("passkey_para_olvido", error);
  return data === true;
}

/**
 * Uso de la passkey de la cuenta (jefe o suplente): guarda el contador de firmas nuevo. La base
 * rechaza un contador que no sube (firma repetida o copiada), igual que en los dispositivos.
 */
export async function passkeyUsadaEnCuenta(credencial: string, usuario: string, contador: number) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("passkey_usada_cuenta", { credencial, usuario, contador });
  if (error) falla("passkey_usada_cuenta", error);
  return data === true;
}

/** Tras verificar la firma de la cuenta: esta sesión de Auth queda con segundo factor. */
export async function marcarSegundoFactor(usuario: string, sesionAuth: string) {
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc("marcar_segundo_factor", { usuario, sesion_auth: sesionAuth });
  if (error) falla("marcar_segundo_factor", error);
}

/** Enlace de instalación (o restablecimiento) de la cuenta de alguien: token en claro, una vez. */
export async function crearInstalacionCuenta(persona: string) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("crear_instalacion_cuenta", { persona });
  if (error || !data) falla("crear_instalacion_cuenta", error);
  return data;
}

export async function instalacionVigente(token: string) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("instalacion_vigente", { token });
  if (error) falla("instalacion_vigente", error);
  const fila = data?.[0];
  return fila ? { nombre: fila.nombre, restablecer: fila.restablecer } : null;
}

/** El correo de una cuenta nueva ya está en Supabase Auth (el enlace NO se gastó). */
export const CORREO_EN_USO = "correo_en_uso" as const;

/**
 * Crea (o restablece) la cuenta de Auth con la contraseña dada y consume el enlace. Devuelve la
 * persona; null si el enlace ya no sirve; CORREO_EN_USO si el correo ya tiene cuenta.
 *
 * Auditoría de arranque (G7): la cuenta NUEVA se crea ANTES de consumir el enlace, así que un
 * correo repetido (o cualquier falla de Auth) no gasta el enlace. Si el enlace dejó de servir entre
 * crear y consumir (otra pestaña lo usó), la cuenta recién creada se borra de Auth para no dejar
 * una cuenta huérfana.
 */
export async function instalarCuenta(token: string, correo: string | null, contrasena: string) {
  const privilegiado = clientePrivilegiado();
  const vigente = await instalacionVigente(token);
  if (!vigente) return null;
  let creado: string | null = null;
  if (!vigente.restablecer) {
    if (!correo) throw new Error("Falta el correo");
    const { data: alta, error: errorAlta } = await privilegiado.auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (errorAlta?.code === "email_exists" || errorAlta?.code === "user_already_exists")
      return CORREO_EN_USO;
    if (errorAlta || !alta.user) falla("crear la cuenta", errorAlta);
    creado = alta.user.id;
  }
  const descartar = async () => {
    if (creado) await privilegiado.auth.admin.deleteUser(creado).catch(() => undefined);
  };
  const { data, error } = await privilegiado
    .schema("app")
    .rpc("consumir_instalacion_cuenta", { token });
  const fila = data?.[0];
  if (error || !fila) {
    await descartar();
    if (error) falla("consumir_instalacion_cuenta", error);
    return null;
  }
  let usuario = fila.auth_user_id;
  let correoFinal = correo;
  if (usuario) {
    await descartar();
    const { data: cambio, error: errorCambio } = await privilegiado.auth.admin.updateUserById(
      usuario,
      { password: contrasena },
    );
    if (errorCambio) falla("restablecer contraseña", errorCambio);
    correoFinal = cambio.user?.email ?? null;
  } else {
    if (!creado) throw new Error("Falta el correo");
    usuario = creado;
  }
  const { error: errorLiga } = await privilegiado
    .schema("app")
    .rpc("ligar_cuenta", { persona: fila.personal_id, usuario });
  if (errorLiga) falla("ligar_cuenta", errorLiga);
  return { personaId: fila.personal_id, nombre: fila.nombre, usuario, correo: correoFinal };
}
