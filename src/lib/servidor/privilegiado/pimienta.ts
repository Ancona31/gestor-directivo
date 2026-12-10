import { createHmac } from "node:crypto";
import { codigoConForma, generarCodigo } from "@/lib/acceso/codigos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { estadoDispositivo, jefeVigente } from "@/lib/datos/sesion";

/**
 * Pimienta del PIN personal (plan técnico de Acceso §2 «Pimienta»). El PIN nunca llega a la base:
 * el servidor manda HMAC-SHA256(pimienta, persona ‖ ':' ‖ PIN) en hex (el «prehash») y la base le
 * aplica bcrypt. Una copia de la base no basta para sacar un PIN de 6 números: falta la pimienta.
 *
 * - `ACCESO_PIMIENTA`: 32 bytes en base64 (`openssl rand -base64 32`). Distinta en producción y en
 *   preview; nunca en el repo ni en la base. Sin ella, todo lo que usa el PIN falla cerrado (no hay
 *   respaldo «sin pimienta»). En local la genera `scripts/supabase-local.sh` en `.env.local`.
 * - `ACCESO_PIMIENTA_ANTERIOR` (opcional): la de antes de una rotación (0815). Cada pimienta tiene
 *   una versión (2…32767) que se deriva de ella misma (`versionDePimienta`), así que rotar no pide
 *   numerar nada. El prehash viaja con su versión («<hex>:<v>») y, mientras la anterior esté puesta,
 *   con el de la anterior detrás («<hex>:<v>,<hex>:<v_anterior>»). La base compara contra el de la
 *   pimienta con la que se guardó cada PIN (un solo bcrypt) y, si era la anterior y acierta, lo
 *   vuelve a guardar con la vigente. Los códigos se buscan con las dos huellas (vigente ‖ anterior).
 *   Rotar: la vigente pasa a ACCESO_PIMIENTA_ANTERIOR, una nueva a ACCESO_PIMIENTA; la anterior se
 *   quita cuando ya no quedan PIN con su versión (y nunca antes de 7 días, por los códigos de alta).
 *
 * Sin ids libres: las funciones que exporta para la app PRIMERO leen la sesión del navegador
 * (persona de su propio teléfono; en la computadora del piso, solo si la sesión es la del piso) y
 * solo entonces calculan. La base vuelve a comprobar que la persona es de su servicio y unidad.
 */

export const LARGO_PIMIENTA = 32;

type Entorno = Readonly<Record<string, string | undefined>>;

/** Decodifica la pimienta (base64 de 32 bytes). Vacía: null. Mal formada: error. */
export function leerPimienta(valor: string | undefined, nombre = "ACCESO_PIMIENTA"): Buffer | null {
  const texto = valor?.trim();
  if (!texto) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(texto)) throw new Error(`${nombre} no es base64.`);
  const bytes = Buffer.from(texto, "base64");
  if (bytes.length !== LARGO_PIMIENTA)
    throw new Error(`${nombre} debe tener ${LARGO_PIMIENTA} bytes (tiene ${bytes.length}).`);
  return bytes;
}

/** La pimienta vigente. Sin ella, error: el PIN no se comprueba ni se guarda (falla cerrada). */
export function pimientaActual(entorno: Entorno = process.env): Buffer {
  const p = leerPimienta(entorno.ACCESO_PIMIENTA);
  if (!p) throw new Error("Falta ACCESO_PIMIENTA (ver .env.example).");
  return p;
}

/** La pimienta anterior a una rotación, si la hay. */
export function pimientaAnterior(entorno: Entorno = process.env): Buffer | null {
  return leerPimienta(entorno.ACCESO_PIMIENTA_ANTERIOR, "ACCESO_PIMIENTA_ANTERIOR");
}

/**
 * Versión de una pimienta para la base (2…32767; la 1 es la de los PIN guardados antes de 0815):
 * se deriva de la pimienta con HMAC, así que no la revela y no hay que llevar la cuenta a mano.
 */
export function versionDePimienta(pimienta: Buffer): number {
  const h = createHmac("sha256", pimienta).update("argus:version-de-pimienta").digest();
  return 2 + (h.readUInt16BE(0) % 32766);
}

interface PimientaConVersion {
  bytes: Buffer;
  version: number;
}

/**
 * La vigente y, si está puesta, la anterior, con sus versiones. Falla cerrada sin la vigente, y
 * también si las dos dan la misma versión (genera otra pimienta: no se distinguirían en la base).
 */
export function pimientas(entorno: Entorno = process.env): {
  vigente: PimientaConVersion;
  anterior: PimientaConVersion | null;
} {
  const v = pimientaActual(entorno);
  const a = pimientaAnterior(entorno);
  const vigente = { bytes: v, version: versionDePimienta(v) };
  if (!a || a.equals(v)) return { vigente, anterior: null };
  const anterior = { bytes: a, version: versionDePimienta(a) };
  if (anterior.version === vigente.version)
    throw new Error(
      "ACCESO_PIMIENTA y ACCESO_PIMIENTA_ANTERIOR dan la misma versión: genera otra.",
    );
  return { vigente, anterior };
}

/** HMAC-SHA256(pimienta, persona ‖ ':' ‖ PIN) en hex: 64 caracteres [0-9a-f]. */
export function hmacPin(pimienta: Buffer, personaId: string, pin: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(personaId)) throw new Error("Persona inválida.");
  if (!/^\d{6}$/.test(pin)) throw new Error("El PIN son 6 números.");
  return createHmac("sha256", pimienta).update(`${personaId.toLowerCase()}:${pin}`).digest("hex");
}

/**
 * El prehash como lo recibe la base (0815): «<hex>:<v>» con la vigente y, durante una rotación,
 * «,<hex>:<v_anterior>» con la anterior. Las funciones que guardan usan solo la vigente; las que
 * comprueban, la que corresponde al PIN guardado.
 */
export function prehashParaBase(
  personaId: string,
  pin: string,
  entorno: Entorno = process.env,
): string {
  const { vigente, anterior } = pimientas(entorno);
  const partes = [`${hmacPin(vigente.bytes, personaId, pin)}:${vigente.version}`];
  if (anterior) partes.push(`${hmacPin(anterior.bytes, personaId, pin)}:${anterior.version}`);
  return partes.join(",");
}

/**
 * Prehash del PIN de la persona del teléfono de ESTA sesión (con nombre fijo). Null si la sesión no
 * es de un teléfono personal o ya se cerró.
 */
export async function prehashPropio(cliente: ClienteSupabase, pin: string): Promise<string | null> {
  const estado = await estadoDispositivo(cliente, { marcar: false }).catch(() => null);
  if (!estado || estado.estado === "cerrada" || !estado.nombreFijo || !estado.personaId)
    return null;
  return prehashParaBase(estado.personaId, pin);
}

/**
 * Prehash del PIN de quien se eligió en la computadora del piso. Solo con la sesión de la
 * computadora del piso; la persona la vuelve a comprobar la base (su servicio y su unidad).
 */
export async function prehashEnPiso(
  cliente: ClienteSupabase,
  personaId: string,
  pin: string,
): Promise<string | null> {
  const estado = await estadoDispositivo(cliente, { marcar: false }).catch(() => null);
  if (!estado || estado.estado === "cerrada" || !estado.compartida) return null;
  if (!/^[0-9a-f-]{36}$/i.test(personaId)) return null;
  return prehashParaBase(personaId, pin);
}

/**
 * Huella de un código de un solo uso (0805): HMAC-SHA256(pimienta, 'codigo:' ‖ CÓDIGO), 32 bytes.
 * El código ya normalizado: 4 números (desde el 10 dic 2026; src/lib/acceso/codigos.ts). La base nunca ve el código
 * en claro, y desde 0816 solo lo busca entre los códigos de la persona elegida
 * (app.revisar_codigo / app.canjear_codigo con p_persona): la fórmula no cambia, así que la
 * `huella` del contrato con Quirófano (app.fn_alta_colegiada_en_bloque) sigue siendo la misma.
 */
export function huellaCodigo(pimienta: Buffer, codigo: string): Buffer {
  if (!codigoConForma(codigo)) throw new Error("Código con formato inválido.");
  return createHmac("sha256", pimienta).update(`codigo:${codigo}`).digest();
}

/**
 * Huella del código escrito para buscarlo (0815): la de la vigente y, durante una rotación, la de
 * la anterior detrás (64 bytes). Los códigos nuevos se crean siempre con la vigente (32 bytes).
 */
export function huellaParaBuscar(codigo: string, entorno: Entorno = process.env): Buffer {
  const { vigente, anterior } = pimientas(entorno);
  const h = huellaCodigo(vigente.bytes, codigo);
  return anterior ? Buffer.concat([h, huellaCodigo(anterior.bytes, codigo)]) : h;
}

/** bytea para PostgREST («\\x…»). */
export function comoBytea(bytes: Buffer): string {
  return `\\x${bytes.toString("hex")}`;
}

/**
 * Códigos nuevos para que el jefe o su suplente los entreguen (alta, uno por persona, u olvido):
 * primero comprueba que la sesión es la de la jefatura y solo entonces genera los códigos y sus
 * huellas. La base vuelve a comprobar al jefe, a cada persona (su servicio y unidad) y, para el de
 * PIN, su huella reciente. Null sin jefatura vigente.
 */
export async function codigosParaJefatura(
  cliente: ClienteSupabase,
  cuantos = 1,
): Promise<{ codigo: string; huella: string; huellaHex: string }[] | null> {
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > 200) return null;
  const jefe = await jefeVigente(cliente).catch(() => null);
  if (!jefe) return null;
  return codigosNuevos(cuantos);
}

/** Códigos y sus huellas (vigente). Interna: quien la llama ya comprobó la sesión. */
export function codigosNuevos(
  cuantos: number,
): { codigo: string; huella: string; huellaHex: string }[] {
  const pimienta = pimientaActual();
  return Array.from({ length: cuantos }, () => {
    const codigo = generarCodigo();
    const bytes = huellaCodigo(pimienta, codigo);
    return { codigo, huella: comoBytea(bytes), huellaHex: bytes.toString("hex") };
  });
}

/**
 * Huella de un código que el servidor ya tiene en claro (el del sello de «No le llegó: ver el
 * código»), para preguntar a la base si sigue vigente. Con la vigente y, rotando, la anterior.
 */
export function huellaDeCodigoConocido(codigo: string): string {
  return comoBytea(huellaParaBuscar(codigo));
}
