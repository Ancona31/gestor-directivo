import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { codigoConForma, type TipoCodigo } from "@/lib/acceso/codigos";
import { contextoAcceso } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { jefeVigente } from "@/lib/datos/sesion";
import { pimientaActual } from "./pimienta";

/**
 * Sello de un código recién creado (0816): el código en claro, cifrado (AES-256-GCM) con una llave
 * que se deriva de la pimienta, para que la pantalla de la jefatura (o del moderador) lo guarde en
 * memoria sin poder leerlo. Sirve para «No le llegó: ver el código» y «Compartir» después de
 * mandarlo por Telegram. La base nunca lo ve; nada se guarda.
 *
 * El sello va atado a quien lo creó (auditoría de la tanda de Telegram): la jefatura de UN servicio
 * (su servicio y su unidad) o el moderador de UNA unidad (servicio nulo). Solo lo abre, mientras el
 * código no venza, la jefatura vigente de ESE servicio o un moderador vigente de ESA unidad, y
 * solo si esa sesión administra todavía a la persona (AdministraA: app.telefono_de con la sesión). Un
 * jefe o moderador de otro servicio u hospital que consiguiera el sello no lo abre.
 */

/** Quién sella: la jefatura de un servicio, o el moderador de una unidad (servicioId nulo). */
export interface DuenoSello {
  servicioId: string | null;
  unidadId: string;
}

export interface ContenidoSello extends DuenoSello {
  personaId: string;
  codigo: string;
  tipo: TipoCodigo;
  venceEn: string;
}

type Entorno = Readonly<Record<string, string | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function llave(entorno: Entorno): Buffer {
  return createHmac("sha256", pimientaActual(entorno)).update("argus:sello-de-codigo").digest();
}

/** base64url(iv ‖ etiqueta ‖ cifrado). */
export function sellarCodigo(datos: ContenidoSello, entorno: Entorno = process.env): string {
  if (!codigoConForma(datos.codigo)) throw new Error("Código con formato inválido.");
  if (!UUID.test(datos.unidadId) || (datos.servicioId !== null && !UUID.test(datos.servicioId)))
    throw new Error("Sello sin dueño.");
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", llave(entorno), iv);
  const cuerpo = Buffer.concat([
    cifra.update(
      JSON.stringify({
        p: datos.personaId,
        c: datos.codigo,
        t: datos.tipo,
        v: datos.venceEn,
        s: datos.servicioId,
        u: datos.unidadId,
      }),
      "utf8",
    ),
    cifra.final(),
  ]);
  return Buffer.concat([iv, cifra.getAuthTag(), cuerpo]).toString("base64url");
}

/** El contenido del sello, o null si no es de este servidor, está alterado o el código venció. */
export function abrirSello(
  sello: string,
  ahora: Date = new Date(),
  entorno: Entorno = process.env,
): ContenidoSello | null {
  try {
    const bytes = Buffer.from(String(sello), "base64url");
    if (bytes.length < 29 || bytes.length > 1024) return null;
    const descifra = createDecipheriv("aes-256-gcm", llave(entorno), bytes.subarray(0, 12));
    descifra.setAuthTag(bytes.subarray(12, 28));
    const texto = Buffer.concat([descifra.update(bytes.subarray(28)), descifra.final()]).toString(
      "utf8",
    );
    const d = JSON.parse(texto) as Record<string, unknown>;
    if (
      typeof d.p !== "string" ||
      typeof d.c !== "string" ||
      !codigoConForma(d.c) ||
      (d.t !== "alta" && d.t !== "pin") ||
      typeof d.v !== "string" ||
      !(Date.parse(d.v) > ahora.getTime()) ||
      typeof d.u !== "string" ||
      !UUID.test(d.u) ||
      (d.s !== null && (typeof d.s !== "string" || !UUID.test(d.s)))
    )
      return null;
    return {
      personaId: d.p,
      codigo: d.c,
      tipo: d.t,
      venceEn: d.v,
      servicioId: d.s as string | null,
      unidadId: d.u,
    };
  } catch {
    return null;
  }
}

/**
 * ¿Puede abrirlo esa sesión? El de la jefatura, la jefatura de ese servicio (y unidad); el del
 * moderador, un moderador de esa unidad.
 */
export function selloEsDe(
  contenido: DuenoSello,
  sesion: { jefe: DuenoSello | null; moderadorDe: string | null },
): boolean {
  if (contenido.servicioId !== null)
    return (
      sesion.jefe !== null &&
      sesion.jefe.servicioId === contenido.servicioId &&
      sesion.jefe.unidadId === contenido.unidadId
    );
  return sesion.moderadorDe !== null && sesion.moderadorDe === contenido.unidadId;
}

/** La jefatura vigente y la unidad que modera quien llama (sin ids libres: de la sesión). */
async function sesionDeQuienEnvia(
  cliente: ClienteSupabase,
): Promise<{ jefe: DuenoSello | null; moderadorDe: string | null }> {
  const [jefe, contexto] = await Promise.all([
    jefeVigente(cliente).catch(() => null),
    contextoAcceso(cliente).catch(() => null),
  ]);
  return {
    jefe:
      jefe?.servicioId && jefe.unidadId
        ? { servicioId: jefe.servicioId, unidadId: jefe.unidadId }
        : null,
    moderadorDe: contexto?.esModerador ? contexto.unidadId : null,
  };
}

/**
 * Dueño del sello que se va a crear con esta sesión: su jefatura (si es jefe o suplente) o, si
 * no, la unidad que modera. Null si no es ninguno.
 */
export async function duenoDelSello(cliente: ClienteSupabase): Promise<DuenoSello | null> {
  const s = await sesionDeQuienEnvia(cliente);
  if (s.jefe) return s.jefe;
  return s.moderadorDe ? { servicioId: null, unidadId: s.moderadorDe } : null;
}

/**
 * ¿Esta sesión administra todavía a esa persona? Lo pregunta quien llama con el cliente de la
 * sesión (envio-codigos.ts: app.telefono_de, que da 42501 si no); aquí no se usa la clave de
 * servicio.
 */
export type AdministraA = (personaId: string) => Promise<boolean>;

/**
 * Abre el sello solo para la jefatura de su servicio o un moderador de su unidad, vigentes y que
 * todavía administren a esa persona (primero la sesión, luego la llave). Null en cualquier otro caso.
 */
export async function abrirSelloParaQuienEnvia(
  cliente: ClienteSupabase,
  sello: string,
  administraA: AdministraA,
): Promise<ContenidoSello | null> {
  const [contenido] = await abrirSellosParaQuienEnvia(cliente, [sello], administraA);
  return contenido ?? null;
}

/** Lo mismo para un lote (una sola lectura de la sesión), en el mismo orden. */
export async function abrirSellosParaQuienEnvia(
  cliente: ClienteSupabase,
  sellos: string[],
  administraA: AdministraA,
): Promise<(ContenidoSello | null)[]> {
  const sesion = await sesionDeQuienEnvia(cliente);
  if (!sesion.jefe && !sesion.moderadorDe) return sellos.map(() => null);
  return Promise.all(
    sellos.map(async (sello) => {
      const contenido = abrirSello(String(sello));
      if (!contenido || !selloEsDe(contenido, sesion)) return null;
      return (await administraA(contenido.personaId).catch(() => false)) ? contenido : null;
    }),
  );
}
