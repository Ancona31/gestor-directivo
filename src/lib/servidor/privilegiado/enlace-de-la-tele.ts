import { createHmac, randomUUID } from "node:crypto";
import { enlaceDeLaTeleEnLaBase } from "@/lib/datos/atencion";
import { bien, mal, mensajeDeBase, type Salida, type SesionJefe } from "@/lib/datos/jefatura/comun";
import {
  leerTele,
  RUTA_TELE,
  type AccionTele,
  type EnlaceDeLaTele,
  type LoDeLaTele,
} from "@/lib/dominio/atencion";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import { clientePrivilegiado } from "./cliente";
import { hashDeToken } from "./enlace-colegiada";
import { qrDelDia } from "./entrada-del-paciente";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * La dirección fija de la tele de turnos (1620), con el mismo trato que las de Quirófano (1394): el token es
 * HMAC-SHA256(pimienta del servidor, «argus:tele-de-turnos:<id>»), la base guarda SOLO su sha256 y, como sale del id, la misma
 * dirección se puede volver a copiar cuando sea.
 *
 * Sin ids libres:
 *  - Jefe (`enlaceDeLaTele`): recibe la sesión del jefe ya comprobada (`SesionJefe`); la base la vuelve a revisar y toma de
 *    ella el servicio. Aquí no se usa la clave de servicio.
 *  - La tele (`leerLaTele`): la «sesión» es el token. PRIMERO su forma y solo entonces, con la clave de servicio,
 *    app.tele_de_turnos, que busca por la huella, frena por origen a quien prueba direcciones y contesta lo mismo si no
 *    existe o se cambió.
 */

const PREFIJO = "argus:tele-de-turnos:";

export const tokenDeLaTele = (id: string, pimienta: Buffer): string =>
  createHmac("sha256", pimienta)
    .update(PREFIJO + id)
    .digest("base64url");

/** Null: a este servidor le falta su clave. */
function lasClaves(): ReturnType<typeof pimientas> | null {
  try {
    return pimientas();
  } catch (e) {
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
}

export async function enlaceDeLaTele(
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
): Promise<Salida<EnlaceDeLaTele>> {
  const claves = lasClaves();
  if (!claves && accion !== "leer")
    return mal(
      "El servidor no tiene su clave para armar direcciones. Avisa a quien lo administra.",
    );
  const id = randomUUID();
  const { data, error } = await enlaceDeLaTeleEnLaBase(
    s.cliente,
    accion,
    visto,
    claves && accion !== "leer"
      ? {
          id,
          hash: comoBytea(hashDeToken(tokenDeLaTele(id, claves.vigente.bytes))),
          version: claves.vigente.version,
        }
      : undefined,
  );
  if (error) return mal(mensajeDeBase(error));
  const { enlace, choque } = data as unknown as {
    enlace: { id: string; version_clave: number } | null;
    choque?: true;
  };
  if (choque)
    return {
      resultado: {
        ok: false,
        error: "Alguien más ya cambió la dirección. La que ves ahora es la nueva.",
      },
      refrescar: true,
    };
  const clave =
    enlace && [claves?.vigente, claves?.anterior].find((x) => x?.version === enlace.version_clave);
  return bien({
    id: enlace?.id ?? null,
    url:
      enlace && clave
        ? `${origen.replace(/\/+$/, "")}${RUTA_TELE}/${tokenDeLaTele(enlace.id, clave.bytes)}`
        : null,
  });
}

/** Lo que enseña la tele. Un token con otra forma no llega a la base. `ip`: para el freno. */
export async function leerLaTele(
  token: string,
  ip: string | null,
  origen: string,
): Promise<LoDeLaTele> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  const hash = comoBytea(hashDeToken(token));
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("tele_de_turnos", { p_hash: hash, p_ip: ip ?? "" });
  if (error) throw new Error("No se pudo leer la tele.");
  const { estado, hoy } = data as { estado: string; hoy?: string };
  return leerTele(data, estado === "abierta" && hoy ? await qrDelDia(hash, hoy, origen) : null);
}
