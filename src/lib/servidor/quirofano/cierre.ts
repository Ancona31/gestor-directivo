"use server";

import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { buscarCie9 } from "@/lib/datos/quirofano/cie";
import { clienteServidor } from "@/lib/datos/servidor";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { causasDe, type TipoNoRealizada } from "@/lib/dominio/quirofano/causas";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";
import type { datosCierre } from "@/lib/dominio/quirofano/cierre";

/**
 * Acciones del cierre de Quirófano (Q3B, 0941): cerrar, registrar como suspendida o cancelada y
 * reprogramar una suspendida. Cierran y registran el jefe, su suplente, los médicos de base y los
 * residentes del servicio (queda a nombre de quien lo llenó); reprogramar, solo el jefe y su
 * suplente. Lo comprueba la base, que toma el servicio y la unidad de la sesión; los ids que llegan
 * se buscan dentro de ellos. Devuelven `{ ok: true, … }` o `{ ok: false, mensaje }`.
 */

export type ResultadoCierre<T = object> =
  ({ ok: true } & T) | { ok: false; mensaje: string; campo: string | null };

const NO_SE_PUDO = "No se pudo guardar. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const DATOS = { ok: false as const, mensaje: "Revisa los datos.", campo: null };

function fallo(
  error: { code?: string; message?: string; hint?: string } | null,
  sinPermiso = "Solo el personal del servicio registra cómo terminó una cirugía.",
): { ok: false; mensaje: string; campo: string | null } {
  const m =
    textoReglaDeFecha(error?.hint, error?.message) ?? (error?.message?.trim() || NO_SE_PUDO);
  const campo = error?.hint ?? null;
  switch (error?.code) {
    case "42501":
      return { ok: false, mensaje: campo === "sin_nombre" ? m : sinPermiso, campo };
    case "40001":
      return { ok: false, mensaje: "Alguien la cambió mientras tanto. Vuelve a cargar.", campo };
    case "P0002":
      return { ok: false, mensaje: "Esa cirugía ya no está. Vuelve a cargar.", campo };
    case "22023":
    case "P0001":
      return { ok: false, mensaje: m, campo };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, campo: null };
  }
}

export interface ResultadoCerrar {
  tardio: boolean;
  rxControl: boolean;
  hbControl: boolean;
  material: number;
  /** 0964: cómo salió el internado (alta, prealta o en evolución) y su motivo; null sin estancia. */
  sale: string | null;
  saleMotivo: string | null;
}

/** Cierra una cirugía realizada (`app.fn_cerrar_cirugia`). */
export async function cerrarCirugiaAccion(
  cirugiaId: string,
  datos: ReturnType<typeof datosCierre>,
  via: "qr" | "mano",
  clave: string,
): Promise<ResultadoCierre<ResultadoCerrar>> {
  if (!esId(cirugiaId) || !esId(clave) || (via !== "qr" && via !== "mano")) return DATOS;
  if (!datos || typeof datos !== "object" || !Array.isArray(datos.material)) return DATOS;
  if (datos.material.length > 60) return DATOS;
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("fn_cerrar_cirugia", {
      p_cirugia: cirugiaId,
      p_datos: JSON.parse(JSON.stringify(datos)),
      p_via: via,
      p_clave: clave,
    });
    if (error) return fallo(error);
    const r = (data ?? {}) as {
      tardio?: boolean;
      rx_control?: boolean;
      hb_control?: boolean;
      material?: number;
      sale?: string | null;
      sale_motivo?: string | null;
    };
    return {
      ok: true,
      tardio: !!r.tardio,
      rxControl: !!r.rx_control,
      hbControl: !!r.hb_control,
      material: r.material ?? 0,
      sale: r.sale ?? null,
      saleMotivo: r.sale_motivo ?? null,
    };
  } catch {
    return fallo(null);
  }
}

export interface DatosNoRealizada {
  tipo: TipoNoRealizada;
  causa: string;
  detalle: string | null;
  queFalta: string | null;
}

/** Registra que no se realizó: suspendida (se reprograma) o cancelada (`app.fn_suspender`). */
export async function noRealizadaAccion(
  cirugiaId: string,
  d: DatosNoRealizada,
  via: "qr" | "mano",
  clave: string,
): Promise<ResultadoCierre<{ causaTexto: string }>> {
  if (!esId(cirugiaId) || !esId(clave) || (via !== "qr" && via !== "mano") || !d) return DATOS;
  if (d.tipo !== "suspendida" && d.tipo !== "cancelada") return DATOS;
  if (!causasDe(d.tipo).includes(d.causa))
    return { ok: false, mensaje: "Falta la causa.", campo: "causa" };
  const detalle = (d.detalle ?? "").trim();
  const falta = (d.queFalta ?? "").trim();
  if (detalle.length > 300 || falta.length > 300)
    return { ok: false, mensaje: "La nota cabe en 300 letras.", campo: "nota" };
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("fn_suspender", {
      p_cirugia: cirugiaId,
      p_tipo: d.tipo,
      p_causa: d.causa,
      p_detalle: (detalle || null) as string,
      p_que_falta: (falta || null) as string,
      p_via: via,
      p_clave: clave,
    });
    if (error) return fallo(error);
    return { ok: true, causaTexto: (data as { causa_texto?: string } | null)?.causa_texto ?? "" };
  } catch {
    return fallo(null);
  }
}

export interface DatosReprogramar {
  salaId: string;
  /** Día quirúrgico «AAAA-MM-DD» y minuto dentro de él (como el tablero). */
  fecha: string;
  inicioMin: number;
  duracionMin: number;
  sinProtocolo?: boolean;
  clave: string;
}

/** Reprograma una suspendida sin recapturar (`app.fn_reprogramar`): solo jefe y suplente. */
export async function reprogramarAccion(
  cirugiaId: string,
  d: DatosReprogramar,
): Promise<
  ResultadoCierre<{ programacionId: string; avisos: { clave: string; texto: string }[] }>
> {
  if (!esId(cirugiaId) || !d || !esId(d.salaId) || !esId(d.clave)) return DATOS;
  if (typeof d.fecha !== "string" || !FECHA.test(d.fecha)) return DATOS;
  if (!Number.isInteger(d.inicioMin) || d.inicioMin < 0 || d.inicioMin >= 2880) return DATOS;
  if (!Number.isInteger(d.duracionMin) || d.duracionMin < 10 || d.duracionMin > 960)
    return { ok: false, mensaje: "Pon la duración de la cirugía.", campo: "duracion" };
  const sinPermiso = "Solo el jefe del servicio y su suplente programan.";
  try {
    const cliente = await clienteServidor();
    const t = await cliente
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: d.fecha, p_minuto: d.inicioMin });
    if (t.error || typeof t.data !== "string") return fallo(t.error, sinPermiso);
    const { data, error } = await cliente.schema("app").rpc("fn_reprogramar", {
      p_cirugia: cirugiaId,
      p_sala: d.salaId,
      p_inicio: t.data,
      p_duracion_min: d.duracionMin,
      p_sin_protocolo: !!d.sinProtocolo,
      p_clave: d.clave,
    });
    if (error) return fallo(error, sinPermiso);
    const r = data as { programacion_id?: string; avisos?: unknown } | null;
    if (!r?.programacion_id) return fallo(null);
    const avisos = Array.isArray(r.avisos)
      ? r.avisos.filter(
          (x): x is { clave: string; texto: string } =>
            !!x && typeof x.clave === "string" && typeof x.texto === "string",
        )
      : [];
    return { ok: true, programacionId: r.programacion_id, avisos };
  } catch {
    return fallo(null);
  }
}

/** Buscador CIE-9 del cierre («¿Cuál se hizo?»): el catálogo del servicio y el global. */
export async function buscarCie9Cierre(texto: string): Promise<OpcionCie[] | null> {
  const s = await capturaVigente();
  if (!s) return null;
  return buscarCie9(s.cliente, String(texto ?? "")).catch(() => null);
}
