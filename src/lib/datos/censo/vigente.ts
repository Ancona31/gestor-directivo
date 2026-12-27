/**
 * Cómo está UN paciente en este momento: lo que un embudo compara antes de guardar. Se lee al abrirlo y otra vez al guardar,
 * con la misma función, para que se comparen igual. Con la sesión de quien toca (la RLS dice qué paciente es suyo).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { protocoloVisto, type DecisionTomada, type Vigente } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** null: ya no está en el censo. Si no se pudo leer, lanza. `valoracion`: el pendiente que se contesta. */
export async function leerVigente(
  cliente: ClienteSupabase,
  estanciaId: string,
  valoracion: string | null = null,
): Promise<Vigente | null> {
  if (!UUID.test(estanciaId)) return null;
  const pendiente = valoracion && UUID.test(valoracion) ? valoracion : null;
  const [e, p, a, v, d] = await Promise.all([
    cliente
      .from("estancias")
      .select(
        "cama, cama_ajena, estado, estado_motivo, grave, grave_motivo, requiere_protocolo, requiere_material",
      )
      .eq("id", estanciaId)
      .is("egreso_en", null)
      .maybeSingle(),
    cliente
      .from("pendientes")
      .select("id, tipo")
      .eq("estancia_id", estanciaId)
      .eq("estado", "abierto")
      .order("id"),
    cliente
      .from("pendiente_actualizaciones")
      .select("id, valor, texto")
      .eq("estancia_id", estanciaId)
      .is("anulada_en", null)
      .order("secuencia", { ascending: false })
      .limit(1),
    pendiente
      ? cliente
          .from("valoracion_vueltas")
          .select("id, quien, respuesta, motivo")
          .eq("estancia_id", estanciaId)
          .or(`madre_id.eq.${pendiente},nodo_id.eq.${pendiente}`)
          .is("anulada_en", null)
          .order("orden", { ascending: false })
          .limit(1)
      : null,
    pendiente
      ? cliente
          .from("valoracion_decisiones")
          .select("id, tipo, decision, a_jefatura")
          .eq("estancia_id", estanciaId)
          .is("anulada_en", null)
          .order("decidida_en", { nullsFirst: true })
          .order("orden")
      : null,
  ]);
  const fallo = e.error ?? p.error ?? a.error ?? v?.error ?? d?.error;
  if (fallo) throw errorCenso(fallo);
  if (!e.data) return null;
  const x = e.data;
  const { cirugia, material } = protocoloVisto({
    ...x,
    pendientes: p.data ?? [],
    material: x.requiere_material,
  });
  return {
    cama: { cama: x.cama, ajena: x.cama_ajena === true },
    estado: { estado: x.estado, motivo: x.estado_motivo },
    grave: { grave: x.grave === true, motivo: x.grave_motivo },
    cirugia,
    material,
    pendientes: (p.data ?? []).map((y) => y.id),
    hoy: a.data?.[0] ?? null,
    valoracion: v?.data?.[0] ?? null,
    decisiones:
      d?.data?.map((y) => ({
        id: y.id,
        tipo: y.tipo,
        decision: (y.decision as DecisionTomada | null) ?? (y.a_jefatura ? "jefe" : null),
      })) ?? null,
  };
}
