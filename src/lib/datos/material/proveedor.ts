import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import { esFecha } from "@/lib/material/contratos";
import {
  canceladasDe,
  concentradoDe,
  lunesDe,
  NOTA_PROVEEDOR_MAX,
  proximosDe,
  solicitudesDe,
  sumarDias,
  type CirugiaCancelada,
  type DiaDelProveedor,
  type LoQueVio,
  type ProximoPorProgramar,
  type RenglonConcentrado,
  type SolicitudDelProveedor,
} from "@/lib/material/proveedor";
import { esId, textoDe, type ClienteSupabase } from "./comun";

/**
 * La página del proveedor de material (1285 y 1289): lo que le toca a su empresa y su respuesta. La
 * base saca de la sesión el servicio, la unidad, la persona y la empresa; aquí no se recibe ninguno.
 */

/** Por qué no se pudo: cada uno se resuelve distinto en la pantalla. */
export type FalloProveedor =
  /** El pedido o el día cambiaron: se recarga y se revisa. */
  | "cambio"
  /** Otra persona de su empresa contestó antes lo mismo (1341): se elige cuál queda. */
  | "choque"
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
  /** Las que se cancelaron, para avisarlo sin interrumpir. */
  canceladas: CirugiaCancelada[];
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
  const [solicitudes, canceladas, proximos, semana, mes] = await Promise.all([
    app.rpc("solicitudes_del_proveedor", {}),
    app.rpc("cirugias_canceladas_del_proveedor"),
    app.rpc("proximos_por_programar"),
    app.rpc("concentrado_material_proveedor", { p_hasta: sumarDias(lunesDe(dia.hoy), 6) }),
    app.rpc("concentrado_material_proveedor", {}),
  ]);
  const error =
    solicitudes.error ?? canceladas.error ?? proximos.error ?? semana.error ?? mes.error;
  if (error) return { ok: false, codigo: falloDe(error).codigo };
  return {
    ok: true,
    valor: {
      dia: { hoy: dia.hoy, tope: dia.tope, zona: dia.zona },
      solicitudes: solicitudesDe(solicitudes.data),
      canceladas: canceladasDe(canceladas.data),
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
  /** Lo que tenía enfrente al abrir: la base no pisa lo que alguien más cambió después. */
  visto: Visto<LoQueVio>;
  /** La misma al repetir lo mismo: por mala señal no se guarda dos veces. */
  clave: string;
}

export type ResultadoRespuesta =
  | { ok: true; estado: string }
  | { ok: false; codigo: FalloProveedor; error: string; choque?: Choque };

const esLoQueVio = (v: unknown): v is LoQueVio =>
  !!v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length <= 501 &&
  Object.values(v).every((x) => x === null || typeof x === "string");

/** Contesta clave por clave. `refrescar`: lo que se veía ya no es lo vigente. */
export async function responderMaterial(
  cliente: ClienteSupabase,
  r: RespuestaDelProveedor,
): Promise<{ resultado: ResultadoRespuesta; refrescar: boolean }> {
  const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 500 && v.every(esId);
  const nota = textoDe(r?.nota).trim();
  if (
    !esId(r?.solicitudId) ||
    !esFecha(r.fecha) ||
    !ids(r.tengo) ||
    !ids(r.noTengo) ||
    !esId(r.clave) ||
    !esLoQueVio(r.visto)
  )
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
    p_visto: r.visto,
    p_clave: r.clave,
  });
  if (error) {
    // Sin refrescar: lo que marcó sigue a la vista mientras elige.
    const choque = choqueDeError(error);
    if (choque)
      return {
        resultado: {
          ok: false,
          codigo: "choque",
          error: "Alguien de tu empresa ya lo contestó.",
          choque,
        },
        refrescar: false,
      };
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
