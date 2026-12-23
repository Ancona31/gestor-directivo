import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import { esFecha } from "@/lib/material/contratos";
import {
  concentradoDe,
  lunesDe,
  NOTA_PROVEEDOR_MAX,
  proximosDe,
  solicitudesDe,
  sumarDias,
  type DiaDelProveedor,
  type ProximoPorProgramar,
  type RenglonConcentrado,
  type SolicitudDelProveedor,
} from "@/lib/material/proveedor";
import { esId, textoDe, type ClienteSupabase } from "./comun";

/**
 * La página del proveedor de material (1342 y 1346): lo que le toca a su empresa y su respuesta. La
 * base saca de la sesión el servicio, la unidad, la persona y la empresa; aquí no se recibe ninguno.
 */

/** Por qué no se pudo: cada uno se resuelve distinto en la pantalla. */
export type FalloProveedor =
  /** El pedido o el día cambiaron: se recarga y se revisa. */
  | "cambio"
  /** Ya es para hoy, o dejó de tener fecha. */
  | "plazo"
  | "sesion"
  | "sin_empresa"
  | "otro";

const SESION = "Tu sesión terminó. Vuelve a entrar para confirmar.";

function falloDe(error: ErrorDeBase): { codigo: FalloProveedor; error: string } {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return error.hint === "sin_empresa"
        ? { codigo: "sin_empresa", error: "Tu cuenta no está ligada a tu empresa." }
        : { codigo: "sesion", error: SESION };
    case "conflicto_version":
      return { codigo: "cambio", error: "El pedido cambió. Ya está al día: revísalo y confirma." };
    case "no_encontrado":
      return { codigo: "cambio", error: "Ese pedido ya no lleva material tuyo." };
    case "regla":
      return { codigo: "plazo", error: "Ya no se puede contestar: cambió la fecha de la cirugía." };
    default:
      return { codigo: "otro", error: "No se guardó. Vuelve a intentarlo." };
  }
}

export interface PaginaDelProveedor {
  dia: DiaDelProveedor;
  solicitudes: SolicitudDelProveedor[];
  proximos: ProximoPorProgramar[];
  concentrado: { semana: RenglonConcentrado[]; mes: RenglonConcentrado[] };
}

/** Todo lo de su página. */
export async function leerPaginaDelProveedor(
  cliente: ClienteSupabase,
): Promise<{ ok: true; valor: PaginaDelProveedor } | { ok: false; codigo: FalloProveedor }> {
  const app = cliente.schema("app");
  const d = await app.rpc("dia_del_proveedor");
  if (d.error) return { ok: false, codigo: falloDe(d.error).codigo };
  const dia = d.data?.[0];
  if (!dia) return { ok: false, codigo: "otro" };
  const [solicitudes, proximos, semana, mes] = await Promise.all([
    app.rpc("solicitudes_del_proveedor", {}),
    app.rpc("proximos_por_programar"),
    app.rpc("concentrado_material_proveedor", { p_hasta: sumarDias(lunesDe(dia.hoy), 6) }),
    app.rpc("concentrado_material_proveedor", {}),
  ]);
  const error = solicitudes.error ?? proximos.error ?? semana.error ?? mes.error;
  if (error) return { ok: false, codigo: falloDe(error).codigo };
  return {
    ok: true,
    valor: {
      dia: { hoy: dia.hoy, tope: dia.tope, zona: dia.zona },
      solicitudes: solicitudesDe(solicitudes.data),
      proximos: proximosDe(proximos.data),
      concentrado: { semana: concentradoDe(semana.data), mes: concentradoDe(mes.data) },
    },
  };
}

export interface RespuestaDelProveedor {
  solicitudId: string;
  /** El día que tenía a la vista: si ya es otro, no se guarda. */
  fecha: string;
  tengo: string[];
  noTengo: string[];
  nota: string;
}

export type ResultadoRespuesta =
  { ok: true; estado: string } | { ok: false; codigo: FalloProveedor; error: string };

/** Contesta clave por clave. `refrescar`: lo que se veía ya no es lo vigente. */
export async function responderMaterial(
  cliente: ClienteSupabase,
  r: RespuestaDelProveedor,
): Promise<{ resultado: ResultadoRespuesta; refrescar: boolean }> {
  const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 500 && v.every(esId);
  const nota = textoDe(r?.nota).trim();
  if (!esId(r?.solicitudId) || !esFecha(r.fecha) || !ids(r.tengo) || !ids(r.noTengo))
    return {
      resultado: { ok: false, codigo: "otro", error: "Datos inválidos. Recarga la página." },
      refrescar: false,
    };
  if (nota.length > NOTA_PROVEEDOR_MAX)
    return {
      resultado: {
        ok: false,
        codigo: "otro",
        error: `La nota cabe en ${NOTA_PROVEEDOR_MAX} letras.`,
      },
      refrescar: false,
    };
  const { data, error } = await cliente.schema("app").rpc("fn_responder_material", {
    p_solicitud: r.solicitudId,
    p_fecha: r.fecha,
    p_tengo: r.tengo,
    p_no_tengo: r.noTengo,
    p_nota: nota || undefined,
  });
  if (error) {
    const f = falloDe(error);
    return {
      resultado: { ok: false, ...f },
      refrescar: f.codigo !== "otro" && f.codigo !== "sesion",
    };
  }
  return {
    resultado: { ok: true, estado: textoDe((data as { estado?: unknown } | null)?.estado) },
    refrescar: true,
  };
}

/** Para la acción: sin sesión de proveedor vigente. */
export const sinSesionDeProveedor = (): ResultadoRespuesta => ({
  ok: false,
  codigo: "sesion",
  error: SESION,
});
