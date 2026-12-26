import { mensajeAlAutorizar, type SolicitudesVistas } from "@/lib/acceso/registro";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import type { Visto } from "@/lib/dominio/guardado";
import { bien, mal, malPorChoque, type Salida } from "./comun";

const FUNCION = {
  jefatura: { autorizar: "fn_autorizar_solicitudes", rechazar: "fn_rechazar_solicitudes" },
  colegiada: {
    autorizar: "fn_autorizar_solicitudes_colegiada",
    rechazar: "fn_rechazar_solicitudes_colegiada",
  },
} as const;

/**
 * Autoriza o no autoriza solicitudes de acceso (1004, 1101, 1321). La base toma el servicio y la
 * unidad de la sesión y solo actúa sobre las suyas. Devuelve cuántas quedaron como se pidió: las
 * que otra persona ya resolvió distinto no se tocan y, si no queda ninguna por hacer, llega el
 * choque (cómo están, quién y cuándo).
 */
export async function resolverSolicitudes(
  cliente: ClienteSupabase,
  p: {
    /** Quién resuelve: la jefatura del servicio o el moderador de la colegiada. */
    de: keyof typeof FUNCION;
    accion: "autorizar" | "rechazar";
    ids: string[];
    visto?: Visto<SolicitudesVistas>;
    /** Qué decir si la sesión ya no tiene permiso. */
    sinSesion: string;
  },
): Promise<Salida<number>> {
  const { data, error } = await cliente
    .schema("app")
    .rpc(FUNCION[p.de][p.accion], { p_ids: p.ids, p_visto: p.visto });
  if (!error) return bien(data ?? 0);
  return (
    malPorChoque(error) ??
    mal(
      p.accion === "autorizar"
        ? mensajeAlAutorizar(error, p.sinSesion)
        : codigoDeSqlstate(error.code) === "sin_permiso"
          ? p.sinSesion
          : "No se pudo guardar. Vuelve a intentarlo.",
    )
  );
}
