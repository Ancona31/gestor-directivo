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
    const [e, c] = await Promise.all([
      cliente
        .from("estancias")
        .select("id, estado, requiere_protocolo, egreso_en")
        .in("id", estancias),
      cliente.from("cirugias").select("id, estancia_id, estado").in("estancia_id", estancias),
    ]);
    if (e.error || c.error) return null;
    const cirugias = c.data ?? [];
    const p = cirugias.length
      ? await cliente
          .from("programaciones_quirofano")
          .select("id, cirugia_id")
          .in(
            "cirugia_id",
            cirugias.map((x) => x.id),
          )
      : { data: [], error: null };
    if (p.error) return null;
    return (e.data ?? []).map((x) => {
      const suyas = cirugias.filter((y) => y.estancia_id === x.id);
      const ids = suyas.map((y) => y.id);
      return {
        estancia: x.id,
        puedeSalir:
          (x.requiere_protocolo === true &&
            !x.egreso_en &&
            (x.estado === "recien_ingresado" || x.estado === "listo_para_programar")) ||
          suyas.some((y) => y.estado !== "realizada" && y.estado !== "cancelada"),
        ids: [
          ...ids,
          ...(p.data ?? []).filter((y) => ids.includes(y.cirugia_id ?? "")).map((y) => y.id),
        ],
      };
    });
  } catch {
    return null;
  }
}
