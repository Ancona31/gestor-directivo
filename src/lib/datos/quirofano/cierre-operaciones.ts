import type { ClienteSupabase } from "@/lib/datos/cookies";
import { ErrorCenso } from "@/lib/datos/censo/errores";
import {
  cerrarEstudioDeImagen,
  prepararEstudioDeImagen,
} from "@/lib/datos/censo/estudios-de-imagen";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { errorComplemento } from "@/lib/dominio/complemento";
import type { QuienCambio } from "@/lib/dominio/guardado";
import { causasDe, type TipoNoRealizada } from "@/lib/dominio/quirofano/causas";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";
import {
  DESTINOS,
  faltaSale,
  motivoDeSalida,
  RAZONES_EVOLUCION,
  SALIDAS_OPERADO,
  type ComoSale,
  type Destino,
  type ResultadoIngreso,
  type datosCierre,
} from "@/lib/dominio/quirofano/cierre";
import { PUNTOS_PROTOCOLO, type PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";

/**
 * Casos de uso del cierre de Quirófano (Q3B, 0941) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next: las acciones de
 * `src/lib/servidor/quirofano/cierre.ts` solo les pasan el cliente de la sesión.
 *
 * Qué cubren: cerrar, registrar como suspendida o cancelada y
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
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return { ok: false, mensaje: campo === "sin_nombre" ? m : sinPermiso, campo };
    case "conflicto_version":
      return { ok: false, mensaje: "Alguien la cambió mientras tanto. Vuelve a cargar.", campo };
    case "no_encontrado":
      return { ok: false, mensaje: "Esa cirugía ya no está. Vuelve a cargar.", campo };
    case "dato_invalido":
    case "regla":
      return { ok: false, mensaje: m, campo };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, campo: null };
  }
}

/** Lo que se contesta cuando ni siquiera se pudo llegar a la base. */
export const NO_SE_PUDO_CERRAR: ResultadoCierre<never> = fallo(null);

export interface ResultadoCerrar {
  tardio: boolean;
  rxControl: boolean;
  hbControl: boolean;
  material: number;
  /** 0964: cómo salió el internado (alta, prealta o en evolución) y su motivo; null sin estancia. */
  sale: string | null;
  saleMotivo: string | null;
  /** 1262: a dónde fue el de consulta externa y cómo quedó su ingreso. */
  destino: Destino | null;
  ingreso: ResultadoIngreso | null;
}

/** Cierra una cirugía realizada (`app.fn_cerrar_cirugia`). */
export async function cerrarCirugia(
  cliente: ClienteSupabase,
  cirugiaId: string,
  datos: ReturnType<typeof datosCierre>,
  via: "qr" | "mano",
  clave: string,
): Promise<ResultadoCierre<ResultadoCerrar>> {
  if (!esId(cirugiaId) || !esId(clave) || (via !== "qr" && via !== "mano")) return DATOS;
  if (!datos || typeof datos !== "object" || !Array.isArray(datos.material)) return DATOS;
  if (datos.material.length > 60) return DATOS;
  if (datos.destino === null)
    return { ok: false, mensaje: "Falta decir a dónde va el paciente.", campo: "destino" };
  // 1136: si no fue la planeada, el complemento de lo que se hizo es obligatorio (la base además
  // rechaza el que es solo el nombre oficial del código).
  if (datos.fue_la_planeada === false) {
    const sinComplemento = errorComplemento("cie9", datos.procedimiento_texto);
    if (sinComplemento) return { ok: false, mensaje: sinComplemento, campo: "planeada" };
  }
  try {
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
      destino?: Destino | null;
      ingreso?: ResultadoIngreso | null;
    };
    return {
      ok: true,
      tardio: !!r.tardio,
      rxControl: !!r.rx_control,
      hbControl: !!r.hb_control,
      material: r.material ?? 0,
      sale: r.sale ?? null,
      saleMotivo: r.sale_motivo ?? null,
      destino: r.destino ?? null,
      ingreso: r.ingreso ?? null,
    };
  } catch {
    return fallo(null);
  }
}

export interface DatosDestino {
  destino: Destino;
  /** Solo cuando el complemento de la solicitud no sirve para ingresar. */
  complemento?: string | null;
}

/**
 * Cambia a dónde fue el operado de consulta externa, ya cerrada su cirugía
 * (`app.fn_destino_tras_cirugia`): «Se quedó internado», «Se fue a casa» (solo si nadie tocó su
 * ingreso) y el reintento de «Falta ingresarlo», con el complemento si hay que escribirlo.
 */
export async function cambiarDestino(
  cliente: ClienteSupabase,
  cirugiaId: string,
  d: DatosDestino,
): Promise<ResultadoCierre<{ destino: Destino | null; ingreso: ResultadoIngreso | null }>> {
  if (!esId(cirugiaId) || !d || !DESTINOS.some((x) => x.clave === d.destino)) return DATOS;
  if (d.complemento) {
    const falta = errorComplemento("cie10", d.complemento);
    if (falta) return { ok: false, mensaje: falta, campo: "complemento" };
  }
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_destino_tras_cirugia", {
      p_cirugia: cirugiaId,
      p_destino: d.destino,
      ...(d.complemento ? { p_complemento: d.complemento } : {}),
    });
    if (error) return fallo(error);
    const r = (data ?? {}) as { destino?: Destino | null; ingreso?: ResultadoIngreso | null };
    return { ok: true, destino: r.destino ?? null, ingreso: r.ingreso ?? null };
  } catch {
    return fallo(null);
  }
}

/** Anula un cierre (`app.fn_anular_cierre`): solo jefe y suplente, con motivo. */
export async function anularCierre(
  cliente: ClienteSupabase,
  cirugiaId: string,
  motivo: string,
): Promise<ResultadoCierre<{ ingresoRetirado: boolean }>> {
  if (!esId(cirugiaId) || typeof motivo !== "string") return DATOS;
  const m = motivo.trim();
  if (m.length < 3 || m.length > 300)
    return { ok: false, mensaje: "Escribe por qué se anula.", campo: "motivo" };
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("fn_anular_cierre", { p_cirugia: cirugiaId, p_motivo: m });
    if (error) return fallo(error, "Solo el jefe o su suplente anulan un cierre.");
    return {
      ok: true,
      ingresoRetirado: !!(data as { ingreso_retirado?: boolean } | null)?.ingreso_retirado,
    };
  } catch {
    return fallo(null);
  }
}

/** Cómo quedó la salida del operado. */
export interface SalidaQueQuedo {
  sale: string;
  motivo: string | null;
  /** Ya había una distinta y lo de este envío no se guardó: quién la puso y cuándo. */
  otra: { por: QuienCambio | null; en: string | null } | null;
}

/**
 * «¿Cómo sale?» de una cirugía ya cerrada de un internado que no tiene salida del operado (las que
 * se cerraron antes de que el cierre lo preguntara, 0964). La base (`app.fn_como_sale`) mira si ya
 * la tiene y la guarda en la misma operación, con la función de Piso que usa el cierre: Piso deja de
 * pedir «Marcar salida del operado» y el paciente sale de «Programado». Si otra persona ya la dijo,
 * vale la suya: la misma contesta «listo»; una distinta vuelve en `otra`.
 */
export async function comoSale(
  cliente: ClienteSupabase,
  cirugiaId: string,
  d: ComoSale,
): Promise<ResultadoCierre<SalidaQueQuedo>> {
  if (!esId(cirugiaId) || !d || typeof d !== "object") return DATOS;
  if (!SALIDAS_OPERADO.some((o) => o.clave === d.sale)) return DATOS;
  if (d.sale === "en_evolucion" && !RAZONES_EVOLUCION.some((r) => r.clave === d.razon))
    return { ok: false, mensaje: "Falta decir por qué sigue en evolución.", campo: "razon" };
  const x: ComoSale = {
    sale: d.sale,
    razon: d.sale === "en_evolucion" ? d.razon : null,
    razonTexto: typeof d.razonTexto === "string" ? d.razonTexto : "",
  };
  if (x.razonTexto.trim().length > 250)
    return { ok: false, mensaje: "La razón cabe en 250 letras.", campo: "razon" };
  if (faltaSale(x))
    return { ok: false, mensaje: "Escribe la razón del médico de base.", campo: "razon" };
  try {
    // El motivo «Complicación posquirúrgica» lleva la que se anotó al cerrar.
    let complicacion: string | null = null;
    if (x.razon === "complicacion") {
      const { data: c, error } = await cliente
        .from("cirugias")
        .select("complicaciones, complicaciones_texto")
        .eq("id", cirugiaId)
        .maybeSingle();
      if (error) return fallo(error);
      complicacion = c?.complicaciones ? c.complicaciones_texto : null;
    }
    const motivo = motivoDeSalida(x, complicacion);
    const { data, error } = await cliente.schema("app").rpc("fn_como_sale", {
      p_cirugia: cirugiaId,
      p_salida: x.sale!,
      ...(motivo ? { p_motivo: motivo } : {}),
    });
    if (error) return fallo(error);
    const r = data as {
      salida: string;
      motivo: string | null;
      otra: SalidaQueQuedo["otra"];
    } | null;
    if (!r) return fallo(null);
    return { ok: true, sale: r.salida, motivo: r.motivo, otra: r.otra };
  } catch {
    return fallo(null);
  }
}

export interface DatosNoRealizada {
  tipo: TipoNoRealizada;
  causa: string;
  detalle: string | null;
  queFalta: string | null;
  /** Los estudios que faltan (consulta externa suspendida). */
  faltan?: PuntoProtocolo[];
}

/** Registra que no se realizó: suspendida (se reprograma) o cancelada (`app.fn_suspender`). */
export async function noRealizada(
  cliente: ClienteSupabase,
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
  const faltan =
    d.tipo === "suspendida" ? PUNTOS_PROTOCOLO.filter((p) => d.faltan?.includes(p)) : [];
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_suspender", {
      p_cirugia: cirugiaId,
      p_tipo: d.tipo,
      p_causa: d.causa,
      p_detalle: (detalle || null) as string,
      p_que_falta: (falta || null) as string,
      ...(faltan.length ? { p_faltan: faltan } : {}),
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
export async function reprogramar(
  cliente: ClienteSupabase,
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

/** Cómo queda el resultado posquirúrgico al cerrar (1129). */
export type DecisionResultado = "fotos" | "en_espera" | "no_aplica";

/**
 * El «Estudio de imagen» del resultado posquirúrgico de una cirugía ya cerrada (1129): el que nació
 * al operarla (`rxc_<cirugía>`), o uno nuevo si no había. Va después de `cerrarCirugia` y nunca lo
 * deshace: si esto falla, la cirugía ya quedó cerrada y el pendiente sigue abierto en Piso.
 */
export async function prepararResultado(
  cliente: ClienteSupabase,
  cirugiaId: string,
): Promise<ResultadoCierre<{ pendienteId: string; estanciaId: string }>> {
  if (!esId(cirugiaId)) return DATOS;
  try {
    const r = await prepararEstudioDeImagen(cliente, { tipo: "rx_control", cirugiaId });
    // Cerrada de nuevo tras anular su cierre (1262): el suyo se canceló y hay uno encadenado abierto.
    if (r.estado === "cancelado") {
      const { data } = await cliente
        .from("pendientes")
        .select("id")
        .eq("estancia_id", r.estanciaId)
        .eq("tipo", "rx_control")
        .eq("estado", "abierto")
        .eq("datos->>cirugia_id", cirugiaId)
        .limit(1);
      if (data?.length) return { ok: true, pendienteId: data[0].id, estanciaId: r.estanciaId };
    }
    return { ok: true, pendienteId: r.pendienteId, estanciaId: r.estanciaId };
  } catch (e) {
    return falloEstudio(e);
  }
}

/** Cierra el resultado con sus fotos ya subidas, lo deja en espera o lo marca «No aplica». */
export async function decidirResultado(
  cliente: ClienteSupabase,
  pendienteId: string,
  decision: DecisionResultado,
): Promise<ResultadoCierre<{ estado: string; nota: string | null }>> {
  if (!esId(pendienteId) || !["fotos", "en_espera", "no_aplica"].includes(decision)) return DATOS;
  try {
    const r = await cerrarEstudioDeImagen(cliente, pendienteId, decision);
    return { ok: true, estado: r.estado, nota: r.nota };
  } catch (e) {
    return falloEstudio(e);
  }
}

function falloEstudio(e: unknown): { ok: false; mensaje: string; campo: string | null } {
  if (e instanceof ErrorCenso)
    return { ok: false, mensaje: e.message || NO_SE_PUDO, campo: e.codigo };
  return fallo(null);
}
