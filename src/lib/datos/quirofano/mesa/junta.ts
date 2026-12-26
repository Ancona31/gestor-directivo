/**
 * La junta en la mesa (P3, 1170) con el cliente que se reciba: la junta pasada, «Otro» servicio del
 * hospital al dar de alta a una persona en la junta y quitar un compromiso anotado por error. Las
 * demás (presentes, compromisos, revisar) están en `operaciones.ts` y `lecturas.ts`. Sin Next.
 */
import type { Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Visto } from "@/lib/dominio/guardado";
import type { CompromisoVisto } from "@/lib/dominio/quirofano/mesa/choque-compromiso";
import type { CompromisoJunta, JuntaPasada } from "@/lib/dominio/quirofano/mesa/junta";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { DATOS, esId, fallo, version, vistoYClaveValidos } from "./comun";
import { leerCompromisosMesa } from "./lecturas";

const VACIA: JuntaPasada = { cicloId: null, anterior: null, fuera: [] };

/** Solo el moderador: la junta anterior y lo que quedó fuera de ella. Vacía si no puede leerla. */
export async function leerJuntaPasada(
  cliente: ClienteSupabase,
  d: { cicloId?: string } = {},
): Promise<JuntaPasada> {
  if (d.cicloId !== undefined && !esId(d.cicloId)) return VACIA;
  const { data, error } = await cliente
    .schema("app")
    .rpc("mesa_junta_pasada", d.cicloId ? { p_ciclo: d.cicloId } : {});
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return VACIA;
  const x = data as unknown as Partial<JuntaPasada>;
  return {
    cicloId: x.cicloId ?? null,
    anterior: x.anterior ?? null,
    fuera: Array.isArray(x.fuera) ? x.fuera : [],
  };
}

/** Los compromisos con el lugar de su cirugía (1170 lo agrega a la misma lectura). */
export async function leerCompromisosJunta(
  cliente: ClienteSupabase,
  d: { cicloId?: string } = {},
): Promise<{ cicloId: string | null; actuales: CompromisoJunta[]; pasados: CompromisoJunta[] }> {
  const r = await leerCompromisosMesa(cliente, d);
  return r as { cicloId: string | null; actuales: CompromisoJunta[]; pasados: CompromisoJunta[] };
}

/**
 * «Otro» servicio al dar de alta en la junta: el que se llama igual, o uno nuevo («solo asiste»).
 */
export async function servicioOtro(
  cliente: ClienteSupabase,
  d: { nombre: string },
): Promise<ResultadoMesa<{ id: string; nombre: string; nuevo: boolean }>> {
  const nombre = String(d?.nombre ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (nombre.length < 2 || nombre.length > 80)
    return { ...DATOS, mensaje: "Escribe el nombre del servicio (de 2 a 80 letras)." };
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mesa_servicio_otro", { p_nombre: nombre });
  if (error) return fallo(error);
  const x = (data ?? {}) as { id?: string; nombre?: string; nuevo?: boolean };
  if (!esId(x.id)) return fallo(null);
  return { ok: true, avisos: [], id: x.id, nombre: String(x.nombre ?? nombre), nuevo: !!x.nuevo };
}

/** Quita un compromiso anotado por error (se anula, no se borra). Solo si sigue por revisar. */
export async function anularCompromiso(
  cliente: ClienteSupabase,
  d: {
    id: string;
    version?: number;
    /** El compromiso entero, como se veía (1466). */
    visto?: Visto<{ compromiso: Omit<CompromisoVisto, "general" | "programacion_id"> }>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (!esId(d?.id) || !vistoYClaveValidos(d)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_anular_compromiso", {
    p_compromiso: d.id,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}
