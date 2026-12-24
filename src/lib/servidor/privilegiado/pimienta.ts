import { createHmac } from "node:crypto";
import { codigoConForma, generarCodigo } from "@/lib/acceso/codigos";
import { comprobar, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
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

/**
 * Qué le falta a la configuración de la pimienta (auditoría de arranque, G2): sin ella nadie crea ni
 * usa su PIN ni un código. Nunca lleva la pimienta ni un pedazo de ella.
 */
export type ProblemaPimienta = "falta" | "mal_formada" | "anterior_mal_formada" | "misma_version";

/**
 * Error de configuración de la pimienta. Las acciones del servidor lo atrapan (esFaltaDePimienta)
 * y responden con un mensaje claro («Avisa a tu jefatura»), nunca «Vuelve a intentarlo».
 */
export class FaltaPimienta extends Error {
  readonly problema: ProblemaPimienta;
  constructor(problema: ProblemaPimienta, mensaje: string) {
    super(mensaje);
    this.name = "FaltaPimienta";
    this.problema = problema;
  }
}

export function esFaltaDePimienta(e: unknown): e is FaltaPimienta {
  return e instanceof FaltaPimienta;
}

/** Lo que devuelven los ayudantes de abajo cuando la pimienta no sirve (en vez de lanzar). */
export const SIN_CLAVE = "sin_clave" as const;

/** Decodifica la pimienta (base64 de 32 bytes). Vacía: null. Mal formada: FaltaPimienta. */
export function leerPimienta(valor: string | undefined, nombre = "ACCESO_PIMIENTA"): Buffer | null {
  const texto = valor?.trim();
  if (!texto) return null;
  const problema = nombre === "ACCESO_PIMIENTA" ? "mal_formada" : "anterior_mal_formada";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(texto))
    throw new FaltaPimienta(problema, `${nombre} no es base64.`);
  const bytes = Buffer.from(texto, "base64");
  if (bytes.length !== LARGO_PIMIENTA)
    throw new FaltaPimienta(
      problema,
      `${nombre} debe tener ${LARGO_PIMIENTA} bytes (tiene ${bytes.length}).`,
    );
  return bytes;
}

/** La pimienta vigente. Sin ella, FaltaPimienta: el PIN no se comprueba ni se guarda. */
export function pimientaActual(entorno: Entorno = process.env): Buffer {
  const p = leerPimienta(entorno.ACCESO_PIMIENTA);
  if (!p) throw new FaltaPimienta("falta", "Falta ACCESO_PIMIENTA (ver .env.example).");
  return p;
}

/**
 * ¿Sirve la configuración de la pimienta? null si sí; si no, qué le falta. Para la salud del
 * despliegue (/api/salud, la prueba de humo) y el aviso de Jefatura › Accesos. No lanza.
 */
export function problemaDePimienta(entorno: Entorno = process.env): ProblemaPimienta | null {
  try {
    pimientas(entorno);
    return null;
  } catch (e) {
    if (esFaltaDePimienta(e)) return e.problema;
    throw e;
  }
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
    throw new FaltaPimienta(
      "misma_version",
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

/** Corre `calcular` y, si la pimienta no sirve, devuelve SIN_CLAVE en vez de lanzar. */
function siHayClave<T>(calcular: () => T): T | typeof SIN_CLAVE {
  try {
    return calcular();
  } catch (e) {
    if (esFaltaDePimienta(e)) return SIN_CLAVE;
    throw e;
  }
}

/**
 * Prehash del PIN de la persona del teléfono de ESTA sesión (con nombre fijo). Null si la sesión no
 * es de un teléfono personal o ya se cerró; SIN_CLAVE si la pimienta del servidor no sirve;
 * SIN_COMPROBAR si no se pudo leer la sesión (no hay prehash: no se manda a la base).
 */
export async function prehashPropio(
  cliente: ClienteSupabase,
  pin: string,
): Promise<string | null | typeof SIN_CLAVE | typeof SIN_COMPROBAR> {
  const estado = await comprobar(estadoDispositivo(cliente, { marcar: false }));
  if (estado === SIN_COMPROBAR) return estado;
  if (!estado || estado.estado === "cerrada" || !estado.nombreFijo || !estado.personaId)
    return null;
  const persona = estado.personaId;
  return siHayClave(() => prehashParaBase(persona, pin));
}

/**
 * Prehash del PIN de quien se eligió en la computadora del piso. Solo con la sesión de la
 * computadora del piso; la persona la vuelve a comprobar la base (su servicio y su unidad).
 * SIN_COMPROBAR como en prehashPropio.
 */
export async function prehashEnPiso(
  cliente: ClienteSupabase,
  personaId: string,
  pin: string,
): Promise<string | null | typeof SIN_CLAVE | typeof SIN_COMPROBAR> {
  const estado = await comprobar(estadoDispositivo(cliente, { marcar: false }));
  if (estado === SIN_COMPROBAR) return estado;
  if (!estado || estado.estado === "cerrada" || !estado.compartida) return null;
  if (!/^[0-9a-f-]{36}$/i.test(personaId)) return null;
  return siHayClave(() => prehashParaBase(personaId, pin));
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

/** La huella seguida de la versión de su pimienta en 2 bytes (big endian), como la lee 0824. */
function conVersion(huella: Buffer, version: number): Buffer {
  const v = Buffer.alloc(2);
  v.writeUInt16BE(version);
  return Buffer.concat([huella, v]);
}

/**
 * Huella del código escrito para buscarlo (0815, 0824): la de la vigente con su versión y, durante
 * una rotación, la de la anterior con la suya detrás (34 o 68 bytes). Con la versión, la base
 * distingue «código equivocado» de «el servidor ya no tiene la clave con la que se creó» y en ese
 * caso no cuenta el intento. Los códigos nuevos se crean con la vigente y su versión (34 bytes).
 */
export function huellaParaBuscar(codigo: string, entorno: Entorno = process.env): Buffer {
  const { vigente, anterior } = pimientas(entorno);
  const h = conVersion(huellaCodigo(vigente.bytes, codigo), vigente.version);
  return anterior
    ? Buffer.concat([h, conVersion(huellaCodigo(anterior.bytes, codigo), anterior.version)])
    : h;
}

/** bytea para PostgREST («\\x…»). */
export function comoBytea(bytes: Buffer): string {
  return `\\x${bytes.toString("hex")}`;
}

/**
 * Códigos nuevos para que el jefe o su suplente los entreguen (alta, uno por persona, u olvido):
 * primero comprueba que la sesión es la de la jefatura y solo entonces genera los códigos y sus
 * huellas. La base vuelve a comprobar al jefe, a cada persona (su servicio y unidad) y, para el de
 * PIN, su huella reciente. Null sin jefatura vigente; SIN_COMPROBAR si no se pudo leer.
 */
export async function codigosParaJefatura(
  cliente: ClienteSupabase,
  cuantos = 1,
): Promise<CodigoNuevo[] | null | typeof SIN_CLAVE | typeof SIN_COMPROBAR> {
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > 200) return null;
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return jefe;
  if (!jefe) return null;
  return siHayClave(() => codigosNuevos(cuantos));
}

export interface CodigoNuevo {
  codigo: string;
  /** bytea («\\x…») con la versión detrás (0824: 32 bytes de HMAC y 2 de versión). */
  huella: string;
  /** 64 hex SIN versión: el campo «huella» de las altas en bloque (contrato con Quirófano). */
  huellaHex: string;
  /** La versión de la pimienta vigente (para app.version_de_codigos_nuevos tras un alta en bloque). */
  version: number;
}

/**
 * Códigos y sus huellas con la vigente. Interna: quien la llama ya comprobó la sesión. Lanza
 * FaltaPimienta si la pimienta no sirve.
 */
export function codigosNuevos(cuantos: number): CodigoNuevo[] {
  const { vigente } = pimientas();
  return Array.from({ length: cuantos }, () => {
    const codigo = generarCodigo();
    const sola = huellaCodigo(vigente.bytes, codigo);
    const bytes = conVersion(sola, vigente.version);
    return {
      codigo,
      huella: comoBytea(bytes),
      huellaHex: sola.toString("hex"),
      version: vigente.version,
    };
  });
}
