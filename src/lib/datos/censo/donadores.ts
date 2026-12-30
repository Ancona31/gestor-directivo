/**
 * Cuántos donadores llegaron (1501): lo que se lee de cada paciente y decir cuántos llegaron. Con la
 * sesión de quien mira; el servicio, los permisos y las reglas los pone la base. Quirófano usa
 * `leerDonadores` con sus pacientes y `textoDonadores` (dominio) para decirlo igual.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { conUnReintento } from "@/lib/datos/errores";
import {
  donadoresDesdeBase,
  type CuentaDonadores,
  type DonadoresPaciente,
} from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

/**
 * Los donadores de cada paciente, por estancia; sin decir de cuáles, los internados del servicio. Si
 * falla, todo se ve igual, sin su dato: lectura pequeña aparte, en paralelo con el censo.
 */
export async function leerDonadores(
  cliente: ClienteSupabase,
  estancias?: readonly string[],
): Promise<Map<string, DonadoresPaciente>> {
  if (estancias?.length === 0) return new Map();
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("donadores_de_pacientes", estancias ? { p_estancias: [...estancias] } : {});
    return error ? new Map() : donadoresDesdeBase(data);
  } catch {
    return new Map();
  }
}

/** Lo que se ha contestado de un pendiente, como está ahora. Si no se pudo leer, lo dice. */
export async function leerCuentasDelPendiente(
  cliente: ClienteSupabase,
  estanciaId: string,
  pendienteId: string,
): Promise<CuentaDonadores[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("donadores_de_pacientes", { p_estancias: [estanciaId] });
  if (error) throw errorCenso(error);
  return donadoresDesdeBase(data).get(estanciaId)?.abiertos[pendienteId] ?? [];
}

export interface LlegaronDonadores {
  pendienteId: string;
  llegaron: number;
  comentario?: string | null;
  /** La última cuenta que se veía de ese pendiente: si otra persona anotó después, no se guarda. */
  visto?: string | null;
  /** Identifica el intento: repetirlo no anota dos veces. */
  clave?: string;
}

export interface DonadoresRegistrados {
  registroId: string;
  /** Con 1 o más el pendiente se completa; con 0 sigue abierto. */
  cerrado: boolean;
  /** Ya estaba guardado: no hay nada nuevo que deshacer. */
  repetido: boolean;
}

/** Dice cuántos paquetes llegaron. */
export async function registrarDonadores(
  cliente: ClienteSupabase,
  d: LlegaronDonadores,
): Promise<DonadoresRegistrados> {
  const { data, error } = await conUnReintento(() =>
    cliente.schema("app").rpc("fn_registrar_donadores", {
      p_pendiente: d.pendienteId,
      p_llegaron: d.llegaron,
      ...(d.comentario ? { p_comentario: d.comentario } : {}),
      ...(d.visto ? { p_visto: d.visto } : {}),
      ...(d.clave ? { p_clave: d.clave } : {}),
    }),
  );
  if (error) throw errorCenso(error);
  const r = data as { registro_id: string; cerrado: boolean; repetido: boolean };
  return { registroId: r.registro_id, cerrado: r.cerrado, repetido: r.repetido };
}

/** Deshace una cuenta de 0, que no completó nada. La que completó se deshace con su pendiente. */
export async function deshacerDonadores(
  cliente: ClienteSupabase,
  registroId: string,
): Promise<void> {
  const { error } = await conUnReintento(() =>
    cliente.schema("app").rpc("fn_deshacer_donadores", { p_registro: registroId }),
  );
  if (error) throw errorCenso(error);
}
