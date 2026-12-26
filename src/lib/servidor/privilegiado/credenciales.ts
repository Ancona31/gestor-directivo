import { codigoDeSqlstate } from "@/lib/datos/errores";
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
 * userID de las passkeys reconocibles (0804). La base exige la sesión personal desbloqueada:
 * null si no lo está. Lanza si no se pudo leer.
 */
export async function manejadorWebauthn(sesion: string) {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("manejador_webauthn", { p_sesion: sesion });
  if (error && codigoDeSqlstate(error.code) === "sin_permiso") return null;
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

/**
 * Cómo terminó la instalación de una cuenta. Cada motivo dice la verdad sobre el enlace:
 *  - enlace_no_sirve:       el enlace ya no servía (o otra pestaña lo usó primero).
 *  - correo_en_uso:         el correo ya tiene cuenta; el enlace NO se gastó.
 *  - fallo_enlace_intacto:  algo falló ANTES de gastar el enlace; sigue sirviendo.
 *  - fallo_enlace_gastado:  algo falló DESPUÉS de gastarlo; hay que pedir otro. La cuenta nueva que
 *                           se alcanzó a crear se borra de Auth: no quedan cuentas huérfanas.
 *  - no_se_sabe:            se perdió la respuesta al gastarlo y tampoco se pudo volver a leer.
 */
export type ResultadoInstalarCuenta =
  | { ok: true; personaId: string; nombre: string; usuario: string; correo: string | null }
  | {
      ok: false;
      motivo:
        | "enlace_no_sirve"
        | "correo_en_uso"
        | "fallo_enlace_intacto"
        | "fallo_enlace_gastado"
        | "no_se_sabe";
    };

type ClientePrivilegiado = ReturnType<typeof clientePrivilegiado>;

/**
 * Crea (o restablece) la cuenta de Auth con la contraseña dada y consume el enlace (auditoría de
 * arranque, G7 y segunda auditoría): la cuenta NUEVA se crea ANTES de consumir el enlace, así que un
 * correo repetido o una falla de Auth no lo gastan. Si algo falla después de consumirlo (ligar la
 * cuenta, poner la contraseña), la cuenta recién creada se borra y el motivo lo dice. Nunca lanza.
 * `privilegiado` solo para las pruebas.
 */
/** ¿El enlace sigue vigente? null: no se pudo saber. */
async function enlaceSigueVigente(privilegiado: ClientePrivilegiado, token: string) {
  try {
    const { data, error } = await privilegiado.schema("app").rpc("instalacion_vigente", { token });
    return error ? null : Boolean(data?.[0]);
  } catch {
    return null;
  }
}

export async function instalarCuenta(
  token: string,
  correo: string | null,
  contrasena: string,
  privilegiado: ClientePrivilegiado = clientePrivilegiado(),
): Promise<ResultadoInstalarCuenta> {
  const no = (motivo: Extract<ResultadoInstalarCuenta, { ok: false }>["motivo"]) =>
    ({ ok: false, motivo }) as const;
  let creado: string | null = null;
  let gastado = false;
  const descartar = async () => {
    if (creado) await privilegiado.auth.admin.deleteUser(creado).catch(() => undefined);
    creado = null;
  };
  try {
    const { data: vig, error: errorVig } = await privilegiado
      .schema("app")
      .rpc("instalacion_vigente", { token });
    if (errorVig) return no("fallo_enlace_intacto");
    const vigente = vig?.[0];
    if (!vigente) return no("enlace_no_sirve");
    if (!vigente.restablecer) {
      if (!correo) return no("fallo_enlace_intacto");
      const { data: alta, error: errorAlta } = await privilegiado.auth.admin.createUser({
        email: correo,
        password: contrasena,
        email_confirm: true,
      });
      if (errorAlta?.code === "email_exists" || errorAlta?.code === "user_already_exists")
        return no("correo_en_uso");
      if (errorAlta || !alta.user) return no("fallo_enlace_intacto");
      creado = alta.user.id;
    }
    const consumo = await privilegiado
      .schema("app")
      .rpc("consumir_instalacion_cuenta", { token })
      .then(
        (r) => r,
        () => ({ data: null, error: { message: "sin respuesta" } }),
      );
    const fila = consumo.data?.[0];
    if (consumo.error || !fila) {
      // Tercera auditoría (I): si la respuesta se perdió (red), el consumo pudo haberse aplicado.
      // Antes de decir «sigue sirviendo», se vuelve a preguntar por el enlace. La cuenta recién
      // creada se borra en cualquier caso: sin la fila no se puede ligar a nadie.
      await descartar();
      if (!consumo.error) return no("enlace_no_sirve");
      const vigenteAun = await enlaceSigueVigente(privilegiado, token);
      if (vigenteAun === null) return no("no_se_sabe");
      return no(vigenteAun ? "fallo_enlace_intacto" : "fallo_enlace_gastado");
    }
    gastado = true;
    let usuario: string;
    let correoFinal = correo;
    if (fila.auth_user_id) {
      // Restablecer: la cuenta ya existía.
      await descartar();
      usuario = fila.auth_user_id;
      const { data: cambio, error: errorCambio } = await privilegiado.auth.admin.updateUserById(
        usuario,
        { password: contrasena },
      );
      if (errorCambio) return no("fallo_enlace_gastado");
      correoFinal = cambio.user?.email ?? null;
    } else {
      if (!creado) return no("fallo_enlace_gastado");
      usuario = creado;
    }
    const { error: errorLiga } = await privilegiado
      .schema("app")
      .rpc("ligar_cuenta", { persona: fila.personal_id, usuario });
    if (errorLiga) {
      await descartar();
      return no("fallo_enlace_gastado");
    }
    creado = null;
    return {
      ok: true,
      personaId: fila.personal_id,
      nombre: fila.nombre,
      usuario,
      correo: correoFinal,
    };
  } catch {
    await descartar();
    return no(gastado ? "fallo_enlace_gastado" : "fallo_enlace_intacto");
  }
}
