/**
 * Fotos de perfil (0809) con el cliente de la SESIÓN de quien llama: la base decide quién es «yo»
 * (su teléfono desbloqueado, o la cuenta del jefe o suplente), de qué servicio y unidad, y qué fotos
 * puede ver. Ningún id de servicio, unidad o ruta llega del cliente. Lo único que hace la clave de
 * servicio (subir el objeto a la ruta reservada) vive en ./privilegiado/fotos.ts.
 *
 * Lectura (también para los avatares de Piso, tanda M): fotosDelServicio(cliente, personas) da una
 * URL firmada de vida corta por persona con foto vigente. La firma la pide la misma sesión: Storage
 * vuelve a evaluar su política (solo la foto vigente del mismo servicio y unidad). Nunca públicas,
 * nunca guardadas en caché del servidor.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";

export const BUCKET_PERFILES = "perfiles";
/** Vida de la URL firmada de una foto de perfil (s): lo que dura una pantalla abierta. */
export const SEGUNDOS_URL_FOTO = 600;

export class ErrorFotos extends Error {
  constructor(
    readonly estado: 400 | 403 | 404 | 429 | 500,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorFotos";
  }
}

function errorDeBase(e: { code?: string } | null): ErrorFotos {
  switch (e?.code) {
    case "42501":
      return new ErrorFotos(403, "La foto se cambia desde tu propio teléfono, desbloqueado.");
    case "54000":
      return new ErrorFotos(429, "Demasiadas fotos seguidas. Espera un poco.");
    case "P0002":
      return new ErrorFotos(404, "No se encontró la foto. Vuelve a intentarlo.");
    case "22023":
      return new ErrorFotos(400, "Esa foto no se puede usar. Elige otra.");
    default:
      return new ErrorFotos(500, "No se pudo guardar la foto. Vuelve a intentarlo.");
  }
}

export interface Reserva {
  id: string;
  ruta: string;
}

/** Reserva la ruta de la foto nueva de la persona de la sesión (la arma la base). */
export async function reservarFoto(cliente: ClienteSupabase): Promise<Reserva> {
  const { data, error } = await cliente.schema("app").rpc("fn_reservar_foto");
  const fila = data?.[0];
  if (error || !fila) throw errorDeBase(error);
  return { id: fila.id, ruta: fila.ruta };
}

/** Confirma la foto subida: queda vigente y la anterior se retira. Devuelve su ruta. */
export async function confirmarFoto(cliente: ClienteSupabase, fotoId: string): Promise<string> {
  const { data, error } = await cliente.schema("app").rpc("fn_confirmar_foto", { p_foto: fotoId });
  if (error || !data) throw errorDeBase(error);
  return data;
}

/** Quita la foto propia («Mi acceso»). true si había una. */
export async function quitarMiFoto(cliente: ClienteSupabase): Promise<boolean> {
  const { data, error } = await cliente.schema("app").rpc("fn_quitar_mi_foto");
  if (error) throw errorDeBase(error);
  return data === true;
}

/** Jefe o suplente: quita la foto de alguien de su servicio. true si había una. */
export async function quitarFotoDe(cliente: ClienteSupabase, personaId: string): Promise<boolean> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_quitar_foto", { p_persona: personaId });
  if (error) {
    if (error.code === "42501")
      throw new ErrorFotos(403, "Solo el jefe del servicio o su suplente quita fotos.");
    throw errorDeBase(error);
  }
  return data === true;
}

export interface MiFoto {
  personalId: string;
  /** URL firmada de vida corta, o null sin foto. */
  url: string | null;
  obligatoria: boolean;
}

/** La foto de la persona de la sesión; null si no hay persona (sin sesión propia o bloqueada). */
export async function miFoto(cliente: ClienteSupabase): Promise<MiFoto | null> {
  const { data, error } = await cliente.schema("app").rpc("mi_foto");
  const fila = data?.[0];
  if (error || !fila) return null;
  return {
    personalId: fila.personal_id,
    obligatoria: fila.obligatoria,
    url: fila.ruta ? await firmar(cliente, fila.ruta) : null,
  };
}

async function firmar(cliente: ClienteSupabase, ruta: string): Promise<string | null> {
  const { data, error } = await cliente.storage
    .from(BUCKET_PERFILES)
    .createSignedUrl(ruta, SEGUNDOS_URL_FOTO);
  return error || !data ? null : data.signedUrl;
}

/**
 * Fotos vigentes de varias personas del servicio de la sesión → { personalId: url firmada }.
 * Quien no tiene foto (o es de otro servicio, o la sesión no puede verlas) no aparece: su avatar
 * cae a iniciales. Nunca lanza: sin fotos, el mapa vacío.
 */
export async function fotosDelServicio(
  cliente: ClienteSupabase,
  personas: readonly string[],
): Promise<Record<string, string>> {
  const unicas = [...new Set(personas.filter(Boolean))].slice(0, 500);
  if (unicas.length === 0) return {};
  const { data, error } = await cliente.schema("app").rpc("fotos_de", { p_personas: unicas });
  if (error || !data?.length) return {};
  const { data: firmadas, error: errorFirma } = await cliente.storage
    .from(BUCKET_PERFILES)
    .createSignedUrls(
      data.map((f) => f.ruta),
      SEGUNDOS_URL_FOTO,
    );
  if (errorFirma || !firmadas) return {};
  const porRuta = new Map(
    firmadas.filter((f) => f.signedUrl && !f.error).map((f) => [f.path, f.signedUrl]),
  );
  const fotos: Record<string, string> = {};
  for (const f of data) {
    const url = porRuta.get(f.ruta);
    if (url) fotos[f.personal_id] = url;
  }
  return fotos;
}
