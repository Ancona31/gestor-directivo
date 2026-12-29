import { createHmac, randomUUID } from "node:crypto";
import { direccionVigente, enlaceEnLaBase } from "@/lib/datos/atencion";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { bien, mal, mensajeDeBase, type Salida, type SesionJefe } from "@/lib/datos/jefatura/comun";
import {
  leerTele,
  lista,
  objeto,
  RUTA_TELE,
  type AccionTele,
  type EnlaceDeLaTele,
  type EnlaceDelPaciente,
  type LoDeLaTele,
} from "@/lib/dominio/atencion";
import { RUTA_PACIENTE } from "@/lib/dominio/atencion-paciente";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import { clientePrivilegiado } from "./cliente";
import { ALMACEN, RUTA_ANUNCIO } from "../anuncios";
import { hashDeToken } from "./enlace-colegiada";
import { PREFIJO_DEL_PACIENTE, qrDelDia } from "./entrada-del-paciente";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * Las direcciones fijas que maneja el jefe, la de la tele de turnos (1432) y la del paciente (1439), con el mismo trato que las de Quirófano (1394): el token es
 * HMAC-SHA256(pimienta del servidor, «argus:tele-de-turnos:<id>»), la base guarda SOLO su sha256 y, como sale del id, la misma
 * dirección se puede volver a copiar cuando sea.
 *
 * Sin ids libres:
 *  - Jefe (`enlaceDeLaTele` y `enlaceDelPaciente`): recibe la sesión del jefe ya comprobada (`SesionJefe`); la base la vuelve a revisar y toma de
 *    ella el servicio. Aquí no se usa la clave de servicio.
 *  - Personal del servicio (`direccionParaElPaciente`): recibe el cliente de su sesión; la base comprueba quién es y de qué
 *    servicio (1480). Solo lee la vigente.
 *  - La tele (`leerLaTele`): la «sesión» es el token. PRIMERO su forma y solo entonces, con la clave de servicio,
 *    app.tele_de_turnos, que busca por la huella, frena por origen a quien prueba direcciones y contesta lo mismo si no
 *    existe o se cambió. La imagen de un anuncio (`imagenDeLaTele`) se busca en eso mismo: con la clave se baja solo la ruta que
 *    dio la base, si ese servicio la enseña hoy.
 */

const PREFIJO = "argus:tele-de-turnos:";

const tokenDe = (prefijo: string, id: string, pimienta: Buffer): string =>
  createHmac("sha256", pimienta)
    .update(prefijo + id)
    .digest("base64url");
export const tokenDeLaTele = (id: string, pimienta: Buffer) => tokenDe(PREFIJO, id, pimienta);

const TELE = { prefijo: PREFIJO, ruta: RUTA_TELE, funcion: "fn_enlace_de_la_tele" } as const;
const PACIENTE = {
  prefijo: PREFIJO_DEL_PACIENTE,
  ruta: RUTA_PACIENTE,
  funcion: "fn_enlace_del_paciente",
} as const;

/** Null: a este servidor le falta su clave. */
function lasClaves(): ReturnType<typeof pimientas> | null {
  try {
    return pimientas();
  } catch (e) {
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
}

export function enlaceDeLaTele(
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
): Promise<Salida<EnlaceDeLaTele>> {
  return enlaceDe(TELE, s, accion, visto, origen, () => ({}));
}

/** La misma que trae el QR de la tele, sin el sello del día: con ella no se saca turno. */
export function enlaceDelPaciente(
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
): Promise<Salida<EnlaceDelPaciente>> {
  return enlaceDe(PACIENTE, s, accion, visto, origen, (o) => ({
    hospital: String(o.hospital ?? ""),
    servicio: String(o.servicio ?? ""),
  }));
}

/** La misma, para ponerla en un papel. Null: aún no hay, o a este servidor le falta la clave con la que se hizo. */
export async function direccionParaElPaciente(
  cliente: ClienteSupabase,
  origen: string,
): Promise<string | null> {
  return armar(PACIENTE, await direccionVigente(cliente), lasClaves(), origen);
}

function armar(
  { prefijo, ruta }: typeof TELE | typeof PACIENTE,
  enlace: { id: string; version_clave: number } | null,
  claves: ReturnType<typeof lasClaves>,
  origen: string,
): string | null {
  const clave =
    enlace && [claves?.vigente, claves?.anterior].find((x) => x?.version === enlace.version_clave);
  return enlace && clave
    ? `${origen.replace(/\/+$/, "")}${ruta}/${tokenDe(prefijo, enlace.id, clave.bytes)}`
    : null;
}

async function enlaceDe<Mas extends object>(
  cual: typeof TELE | typeof PACIENTE,
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
  mas: (o: Record<string, unknown>) => Mas,
): Promise<Salida<EnlaceDeLaTele & Mas>> {
  const { prefijo, funcion } = cual;
  const claves = lasClaves();
  if (!claves && accion !== "leer")
    return mal(
      "El servidor no tiene su clave para armar direcciones. Avisa a quien lo administra.",
    );
  const id = randomUUID();
  const { data, error } = await enlaceEnLaBase(
    s.cliente,
    funcion,
    accion,
    visto,
    claves && accion !== "leer"
      ? {
          id,
          hash: comoBytea(hashDeToken(tokenDe(prefijo, id, claves.vigente.bytes))),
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
  return bien({
    ...mas(data as Record<string, unknown>),
    id: enlace?.id ?? null,
    url: armar(cual, enlace, claves, origen),
  });
}

async function buscar(hash: string, ip: string | null): Promise<unknown> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("tele_de_turnos", { p_hash: hash, p_ip: ip ?? "" });
  if (error) throw new Error("No se pudo leer la tele.");
  return data;
}

/** Lo que enseña la tele. Un token con otra forma no llega a la base. `ip`: para el freno. */
export async function leerLaTele(
  token: string,
  ip: string | null,
  origen: string,
): Promise<LoDeLaTele> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  const hash = comoBytea(hashDeToken(token));
  const data = await buscar(hash, ip);
  const { estado, hoy } = data as { estado: string; hoy?: string };
  return leerTele(data, estado === "abierta" && hoy ? await qrDelDia(hash, hoy, origen) : null);
}

/** La imagen de un anuncio que esa tele enseña hoy; null, no la enseña o no se pudo leer. */
export async function imagenDeLaTele(
  token: string,
  ip: string | null,
  imagen: string,
): Promise<ArrayBuffer | null> {
  if (!TOKEN_ENLACE.test(token)) return null;
  const { anuncios } = objeto(await buscar(comoBytea(hashDeToken(token)), ip));
  const ruta = lista(anuncios).find((a) => a.imagen === imagen)?.ruta;
  if (typeof ruta !== "string" || !RUTA_ANUNCIO.test(ruta)) return null;
  const { data } = await clientePrivilegiado().storage.from(ALMACEN).download(ruta);
  return data ? data.arrayBuffer() : null;
}
