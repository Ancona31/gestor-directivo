import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { codigoConForma, type TipoCodigo } from "@/lib/acceso/codigos";
import { esModerador } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { jefeVigente } from "@/lib/datos/sesion";
import { pimientaActual } from "./pimienta";

/**
 * Sello de un código recién creado (0816): el código en claro, cifrado (AES-256-GCM) con una llave
 * que se deriva de la pimienta, para que la pantalla de la jefatura (o del moderador) lo guarde en
 * memoria sin poder leerlo. Sirve para «No le llegó: ver el código» y «Compartir» después de
 * mandarlo por Telegram: el servidor solo lo abre si quien lo pide sigue siendo jefe, suplente o
 * moderador, y mientras el código no venza. La base nunca lo ve; nada se guarda.
 */

interface ContenidoSello {
  personaId: string;
  codigo: string;
  tipo: TipoCodigo;
  venceEn: string;
}

type Entorno = Readonly<Record<string, string | undefined>>;

function llave(entorno: Entorno): Buffer {
  return createHmac("sha256", pimientaActual(entorno)).update("argus:sello-de-codigo").digest();
}

/** base64url(iv ‖ etiqueta ‖ cifrado). */
export function sellarCodigo(datos: ContenidoSello, entorno: Entorno = process.env): string {
  if (!codigoConForma(datos.codigo)) throw new Error("Código con formato inválido.");
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", llave(entorno), iv);
  const cuerpo = Buffer.concat([
    cifra.update(
      JSON.stringify({ p: datos.personaId, c: datos.codigo, t: datos.tipo, v: datos.venceEn }),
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
    const d = JSON.parse(texto) as { p?: unknown; c?: unknown; t?: unknown; v?: unknown };
    if (
      typeof d.p !== "string" ||
      typeof d.c !== "string" ||
      !codigoConForma(d.c) ||
      (d.t !== "alta" && d.t !== "pin") ||
      typeof d.v !== "string" ||
      !(Date.parse(d.v) > ahora.getTime())
    )
      return null;
    return { personaId: d.p, codigo: d.c, tipo: d.t, venceEn: d.v };
  } catch {
    return null;
  }
}

/**
 * Abre el sello solo para la jefatura vigente o un moderador vigente (sin ids libres: primero la
 * sesión, luego la llave). Null en cualquier otro caso.
 */
export async function abrirSelloParaQuienEnvia(
  cliente: ClienteSupabase,
  sello: string,
): Promise<ContenidoSello | null> {
  const jefe = await jefeVigente(cliente).catch(() => null);
  if (!jefe && !(await esModerador(cliente).catch(() => false))) return null;
  return abrirSello(sello);
}
