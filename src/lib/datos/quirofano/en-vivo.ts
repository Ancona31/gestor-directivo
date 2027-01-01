/**
 * Lecturas de Quirófano en vivo (0851) con el cliente que se reciba: el canal privado de la unidad
 * (`app.quirofano_canal()` + el token de la sesión de quien mira) y la huella de lo que se ve entre
 * dos fechas (`app.quirofano_version`). No conocen Next: las acciones de
 * `src/lib/servidor/quirofano/en-vivo.ts` les pasan el cliente de la sesión. La unidad la decide la
 * base, nunca el llamador. Cualquier falla es null; ninguna escribe nada.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { PacienteEnQuirofano } from "@/lib/en-vivo/filtro-quirofano";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/** Proveedor, kiosko o sin sesión: null. */
export async function leerCanalQuirofano(cliente: ClienteSupabase): Promise<CanalEnVivo | null> {
  try {
    const [{ data: topico, error }, { data: sesion }] = await Promise.all([
      cliente.schema("app").rpc("quirofano_canal"),
      cliente.auth.getSession(),
    ]);
    const s = sesion.session;
    if (error || typeof topico !== "string" || !topico || !s?.access_token) return null;
    return { topico, token: s.access_token, expira: (s.expires_at ?? 0) * 1000 };
  } catch {
    return null;
  }
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** A lo más 62 días (lo acota la base). */
export async function leerVersionQuirofano(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<string | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

/**
 * Con qué se pinta una pantalla de Quirófano (1552), pedido ANTES que sus datos: el cursor del registro de
 * cambios si el servicio ya lee por él (`esCursor`) o, si no, la huella de arriba. Una sola consulta.
 */
export async function leerHuellaDeQuirofano(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<string | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("huella_de_quirofano", { p_desde: desde, p_hasta: hasta });
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOPE = 50;

/**
 * De esos internamientos, cuáles pueden salir en una pantalla de Quirófano y con qué ids (0980 y
 * 1155: la cola lleva a los de protocolo recién ingresados o listos). La RLS deja ver solo los del
 * servicio. El que no vuelve no se pudo leer: quien llama lo trata como duda. null: falló la lectura.
 */
export async function leerPacientesEnQuirofano(
  cliente: ClienteSupabase,
  estancias: string[],
): Promise<PacienteEnQuirofano[] | null> {
  if (!Array.isArray(estancias) || !estancias.length || estancias.length > TOPE) return null;
  if (!estancias.every((e) => typeof e === "string" && UUID.test(e))) return null;
  try {
    // Todas las cirugías del paciente, no solo las ligadas a este internamiento: la de un externo que se
    // interna sigue sin ligar y su tarjeta también enseña lo que se contesta en Piso (sus alergias).
    const { data, error } = await cliente
      .from("estancias")
      .select(
        "id, estado, requiere_protocolo, egreso_en, pacientes!estancias_paciente_id_unidad_id_fkey(cirugias!cirugias_paciente_id_unidad_id_fkey(id, estado, programaciones_quirofano!programaciones_quirofano_cirugia_id_servicio_id_fkey(id)))",
      )
      .in("id", estancias);
    if (error) return null;
    return (data ?? []).flatMap((x) => {
      // Sin poder leer al paciente no se sabe si tiene cirugías: se omite, para que cuente como duda.
      if (!x.pacientes) return [];
      const suyas = x.pacientes.cirugias;
      return {
        estancia: x.id,
        puedeSalir:
          (x.requiere_protocolo === true &&
            !x.egreso_en &&
            (x.estado === "recien_ingresado" || x.estado === "listo_para_programar")) ||
          suyas.some((y) => y.estado !== "realizada" && y.estado !== "cancelada"),
        ids: suyas.flatMap((y) => [y.id, ...y.programaciones_quirofano.map((p) => p.id)]),
      };
    });
  } catch {
    return null;
  }
}
