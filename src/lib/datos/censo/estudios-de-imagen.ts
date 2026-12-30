/**
 * Estudio de imagen con fotos (1129): el pendiente al que se ligan las fotos de la lesión o del
 * resultado posquirúrgico (`app.fn_preparar_estudio_de_imagen`) y cómo queda
 * (`app.fn_cerrar_estudio_de_imagen`). La subida de cada foto (con su vista) va por
 * `prepararSubidaAdjunto` del servidor. Con el cliente de la sesión de quien captura: la base toma
 * el servicio de la sesión y busca dentro de él. Nunca con la clave de servicio.
 */
import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  DecisionEstudio,
  MomentoEstudio,
  MotivoSinEstudio,
} from "@/lib/dominio/censo/estudios-de-imagen";
import type { Adjunto } from "@/lib/dominio/censo";
import { pideFoto } from "@/lib/dominio/pendientes-recurrentes";
import { conUnReintento, faltaLaFuncion } from "@/lib/datos/errores";
import { ErrorCenso, errorCenso } from "./errores";
import { deshacerHecho } from "./operaciones";

type FuncionesApp = Database["app"]["Functions"];

async function llamar<N extends keyof FuncionesApp>(
  cliente: ClienteSupabase,
  nombre: N,
  args: FuncionesApp[N]["Args"],
): Promise<unknown> {
  const rpc = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await conUnReintento(() => rpc.call(cliente.schema("app"), nombre, args));
  if (error) throw errorCenso(error);
  return data;
}

export interface EstudioPreparado {
  pendienteId: string;
  estado: "abierto" | "resuelto" | "cancelado";
  estanciaId: string;
  cirugiaId: string | null;
  momento: MomentoEstudio | null;
}

/**
 * El pendiente al que se ligan las fotos: la radiografía de la lesión (`rx_lesion`, con o sin
 * protocolo) o el estudio de imagen del resultado (`rx_control`; con `cirugiaId`, el que nació al
 * operarla). Lo deja abierto si no había; repetir da el mismo.
 */
export async function prepararEstudioDeImagen(
  cliente: ClienteSupabase,
  d: { tipo: "rx_lesion" | "rx_control"; estanciaId?: string; cirugiaId?: string },
): Promise<EstudioPreparado> {
  const r = (await llamar(cliente, "fn_preparar_estudio_de_imagen", {
    p_tipo: d.tipo,
    ...(d.estanciaId ? { p_estancia: d.estanciaId } : {}),
    ...(d.cirugiaId ? { p_cirugia: d.cirugiaId } : {}),
  })) as {
    pendiente_id: string;
    estado: EstudioPreparado["estado"];
    estancia_id: string;
    cirugia_id: string | null;
    momento: MomentoEstudio | null;
  };
  return {
    pendienteId: r.pendiente_id,
    estado: r.estado,
    estanciaId: r.estancia_id,
    cirugiaId: r.cirugia_id ?? null,
    momento: r.momento ?? null,
  };
}

export interface EstudioCerrado {
  pendienteId: string;
  estado: "abierto" | "resuelto" | "cancelado";
  /** Ya estaba cerrado (doble toque u otra persona). */
  repetido: boolean;
  /** «Con foto: Rx AP y lateral», si se cerró con fotos. */
  nota: string | null;
}

/**
 * Cómo queda el estudio: con fotos (se cierra; exige al menos una foto con vista ya confirmada),
 * sin estudio (queda abierto con su motivo), no aplica (se cancela) o en espera (resultado que aún
 * no sale; queda abierto).
 */
export async function cerrarEstudioDeImagen(
  cliente: ClienteSupabase,
  pendienteId: string,
  decision: DecisionEstudio,
  motivo?: { motivo: MotivoSinEstudio; texto?: string },
): Promise<EstudioCerrado> {
  const r = (await llamar(cliente, "fn_cerrar_estudio_de_imagen", {
    p_pendiente: pendienteId,
    p_decision: decision,
    ...(motivo ? { p_motivo: motivo.motivo } : {}),
    ...(motivo?.texto ? { p_texto: motivo.texto } : {}),
  })) as {
    pendiente_id: string;
    estado: EstudioCerrado["estado"];
    repetido?: boolean;
    nota?: string | null;
  };
  return {
    pendienteId: r.pendiente_id,
    estado: r.estado,
    repetido: !!r.repetido,
    nota: r.nota ?? null,
  };
}

export interface RespuestaDeImagen {
  pendienteId: string;
  estado: "abierto" | "resuelto" | "cancelado";
  /** Ya estaba así (doble toque, o la contestó igual otra persona): no hay nada propio que deshacer. */
  repetido: boolean;
}
interface RespuestaCruda {
  pendiente_id: string;
  estado: RespuestaDeImagen["estado"];
  repetido?: boolean;
}

/**
 * «Sí aplica» o «No aplica» de la imagen de la lesión o del control (1314). `visto` es lo que la
 * persona tenía a la vista (null: ese paciente aún no tenía ese estudio): si alguien más lo cambió, la
 * base lo dice en lugar de pisarlo. Las fotos no se borran.
 */
export async function responderEstudioDeImagen(
  cliente: ClienteSupabase,
  d: {
    estanciaId: string;
    tipo: "rx_lesion" | "rx_control";
    aplica: boolean;
    visto: { pendienteId: string; estado: "abierto" | "resuelto" | "cancelado" } | null;
  },
): Promise<RespuestaDeImagen> {
  const r = (await llamar(cliente, "fn_responder_estudio_de_imagen", {
    p_estancia: d.estanciaId,
    p_tipo: d.tipo,
    p_aplica: d.aplica,
    ...(d.visto ? { p_pendiente: d.visto.pendienteId, p_estado: d.visto.estado } : {}),
  })) as RespuestaCruda;
  return { pendienteId: r.pendiente_id, estado: r.estado, repetido: !!r.repetido };
}

/** «Deshacer» de esa respuesta: la imagen regresa justo a lo que había (1314). */
export async function deshacerRespuestaDeImagen(
  cliente: ClienteSupabase,
  /** El pendiente que dejó la respuesta. */
  pendienteId: string,
): Promise<RespuestaDeImagen> {
  const r = (await llamar(cliente, "fn_deshacer_respuesta_de_imagen", {
    p_pendiente: pendienteId,
  })) as RespuestaCruda;
  return { pendienteId: r.pendiente_id, estado: r.estado, repetido: !!r.repetido };
}

/** Cuántas fotos vivas tiene ya un pendiente (1314). */
export async function fotosGuardadas(
  cliente: ClienteSupabase,
  pendienteId: string,
): Promise<number> {
  return Number(await llamar(cliente, "fotos_guardadas", { p_pendiente: pendienteId })) || 0;
}

/** Las fotos vivas de un pendiente, de la primera a la última (1386). */
export async function fotosDelPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
): Promise<Adjunto[]> {
  return (await llamar(cliente, "fotos_del_pendiente", { p_pendiente: pendienteId })) as Adjunto[];
}

/** Corre `nueva`; si la base aún no tiene esa función (la app se publicó antes), `deAntes`. */
async function oDeAntes<T>(nueva: () => Promise<T>, deAntes: () => Promise<T>): Promise<T> {
  try {
    return await nueva();
  } catch (e) {
    if (e instanceof ErrorCenso && faltaLaFuncion(e.sqlstate)) return deAntes();
    throw e;
  }
}

export interface CierreConFotos {
  /** El que quedó cerrado; «cancelado»: mientras se subían, otra persona marcó «No aplica». */
  pendienteId: string;
  estado: "abierto" | "resuelto" | "cancelado";
  nota: string | null;
  /** Lo cerró este guardado: hay algo propio que deshacer. Repetirlo con la misma clave contesta lo mismo. */
  cambio: boolean;
}

/**
 * Cierra el pendiente con las fotos que se acaban de guardar (1406). La base anota cuáles son, para que «Deshacer»
 * regrese justo eso. Sin esa función, `deAntes` cierra como siempre y, al deshacer, la foto se queda.
 */
export async function cerrarConFotos(
  cliente: ClienteSupabase,
  d: { pendienteId: string; archivos: readonly string[]; clave: string; nota?: string },
  deAntes: () => Promise<CierreConFotos>,
): Promise<CierreConFotos> {
  return oDeAntes(async () => {
    const r = (await llamar(cliente, "fn_cerrar_con_fotos", {
      p_pendiente: d.pendienteId,
      p_fotos: [...d.archivos],
      p_clave: d.clave,
      ...(d.nota ? { p_nota: d.nota } : {}),
    })) as Omit<CierreConFotos, "pendienteId"> & { pendiente_id: string };
    return { pendienteId: r.pendiente_id, estado: r.estado, nota: r.nota, cambio: r.cambio };
  }, deAntes);
}

/** El abierto que siguió a uno deshecho (esa función contesta el de antes). Ya se deshizo: si no se lee, no es un error. */
async function elQueSigue(cliente: ClienteSupabase, pendienteId: string): Promise<string | null> {
  const { data } = await cliente
    .from("pendientes")
    .select("id")
    .eq("anterior_id", pendienteId)
    .eq("estado", "abierto")
    .limit(2);
  return data?.length === 1 ? data[0].id : null;
}

/**
 * «Deshacer» de cualquier hecho: regresa el pendiente y, con él, las fotos de ese mismo toque, todo o nada (1406).
 * `fotoSeQueda`: no consta qué fotos eran las de ese cierre, y las que tiene ahí siguen. `pendienteId`: el que quedó
 * abierto (es otra fila); null, no se pudo saber.
 */
export async function deshacerHechoConFotos(
  cliente: ClienteSupabase,
  pendienteId: string,
  clave?: string,
): Promise<{ fotoSeQueda: boolean; pendienteId: string | null }> {
  return oDeAntes(
    async () => {
      const r = (await llamar(cliente, "fn_deshacer_con_fotos", {
        p_pendiente: pendienteId,
        ...(clave ? { p_clave: clave } : {}),
      })) as { se_queda: boolean };
      return { fotoSeQueda: r.se_queda, pendienteId: await elQueSigue(cliente, pendienteId) };
    },
    async () => {
      const fotos = await fotosGuardadas(cliente, pendienteId);
      const sigue = await deshacerHecho(cliente, pendienteId, clave);
      return { fotoSeQueda: fotos > 0, pendienteId: sigue };
    },
  );
}

/** De estos pendientes, los que se pidieron «Con foto» y aún no la tienen (1315). */
export async function losQueEsperanSuFoto(
  cliente: ClienteSupabase,
  pendientes: readonly { id: string; datos?: unknown }[],
): Promise<ReadonlySet<string>> {
  const piden = pendientes.filter((p) => pideFoto(p.datos));
  const fotos = await Promise.all(piden.map((p) => fotosGuardadas(cliente, p.id)));
  return new Set(piden.filter((_, i) => fotos[i] === 0).map((p) => p.id));
}
