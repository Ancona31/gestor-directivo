import { createHmac } from "node:crypto";
import { hojaParaElJefe } from "@/lib/datos/atencion";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";
import { objeto, siHay } from "@/lib/dominio/atencion";
import { armarHoja, type LaHoja } from "@/lib/dominio/atencion-incapacidad";
import { RUTA_DOCUMENTO } from "@/lib/dominio/atencion-paciente";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import { trazoQR } from "@/lib/pdf/trazo-qr";
import { clientePrivilegiado } from "./cliente";
import { hashDeToken } from "./enlace-colegiada";
import { comoBytea, pimientas } from "./pimienta";

/**
 * La hoja que hace un paciente (1440; docs/especificacion/atencion-a-pacientes.md §4), abierta con su código y sin cuenta. Como
 * las otras direcciones públicas: el token es HMAC-SHA256(pimienta, «argus:atencion-documento:<id>») y la base guarda solo su
 * sha256. Vence sola.
 *
 * Sin ids libres: PRIMERO la forma del token; con la clave de servicio, app.atencion_documento busca por la huella y contesta lo
 * mismo si no existe o ya venció. La clave descarga solo las rutas de logo que dio la base. Con `jefe`, su sesión ya comprobada
 * (`SesionJefe`): la lee con ella, sin la clave, y la base toma de ahí el servicio; así la abre aunque la página esté apagada (1526).
 */

const PREFIJO = "argus:atencion-documento:";
const tokenDe = (id: string, clave: Buffer) =>
  createHmac("sha256", clave)
    .update(PREFIJO + id)
    .digest("base64url");

/** La de un documento que ya existe; null, se hizo con una clave que ya no está. */
export function direccionDelDocumento(id: string, version: number): string | null {
  const { vigente, anterior } = pimientas();
  const clave = [vigente, anterior].find((c) => c?.version === version);
  return clave ? tokenDe(id, clave.bytes) : null;
}

/** Lo que guarda la base de la dirección de uno nuevo, o de uno que se corrige. */
export function direccionNueva(id: string): { hash: string; version: number } {
  const { vigente } = pimientas();
  return { hash: comoBytea(hashDeToken(tokenDe(id, vigente.bytes))), version: vigente.version };
}

async function buscar(token: string, ip: string | null, jefe?: SesionJefe): Promise<unknown> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  if (jefe) return hojaParaElJefe(jefe, comoBytea(hashDeToken(token)));
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("atencion_documento", { p_hash: comoBytea(hashDeToken(token)), p_ip: ip ?? "" });
  if (error) throw new Error("No se pudo abrir el documento.");
  return data;
}

export async function leerDocumento(
  token: string,
  ip: string | null,
  origen: string,
  jefe?: SesionJefe,
): Promise<LaHoja> {
  const datos = await buscar(token, ip, jefe);
  return armarHoja(datos, trazoQR(`${origen.replace(/\/+$/, "")}${RUTA_DOCUMENTO}/${token}`));
}

export type CualLogo = "principal" | "secundario";
const RUTA_LOGO = /^[0-9a-f-]{36}\/logo-(principal|secundario)-[0-9a-f-]{36}\.png$/;

/** Un logo de Configuración, solo mientras la hoja abre. Sin él, o si no se pudo leer, null: la hoja va sin hueco. */
export async function logoDelDocumento(
  token: string,
  ip: string | null,
  cual: CualLogo,
  jefe?: SesionJefe,
): Promise<ArrayBuffer | null> {
  const { identidad } = objeto(await buscar(token, ip, jefe));
  const ruta = siHay(objeto(identidad)[cual === "principal" ? "logo" : "logo_secundario"]);
  if (!ruta || !RUTA_LOGO.test(ruta)) return null;
  const { data } = await clientePrivilegiado().storage.from("identidad").download(ruta);
  return data ? data.arrayBuffer() : null;
}
