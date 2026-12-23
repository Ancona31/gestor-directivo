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
import { errorCenso } from "./errores";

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
  const { data, error } = await rpc.call(cliente.schema("app"), nombre, args);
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
