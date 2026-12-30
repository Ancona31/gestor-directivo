/**
 * Cómo está UN paciente en este momento: lo que un embudo compara antes de guardar. Se lee al abrirlo y otra vez al guardar,
 * con la misma función, para que se comparen igual. Con la sesión de quien toca (la RLS dice qué paciente es suyo).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  cirugiaYMaterialVistos,
  type DecisionTomada,
  type EnvioAnterior,
  type EstudioAbierto,
  type LaboratoriosVistos,
  type Vigente,
} from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DelProtocolo = Required<Pick<Vigente, "vpo" | "vpa" | "labs" | "estudios">>;

/** Lo que se captura en «Completar protocolo», como está en la base. */
async function leerProtocolo(cliente: ClienteSupabase, estanciaId: string): Promise<DelProtocolo> {
  const [v, l, p] = await Promise.all([
    cliente
      .from("valoraciones")
      .select("id, tipo, resultado, nota")
      .eq("estancia_id", estanciaId)
      .in("tipo", ["vpo", "vpa"])
      .is("anulado_en", null)
      .order("secuencia", { ascending: false }),
    cliente
      .from("laboratorios")
      .select("id, hb, tp:tp_seg, plaquetas, glucosa, tsh")
      .eq("estancia_id", estanciaId)
      .is("anulado_en", null)
      .order("tomado_en", { ascending: false })
      .order("secuencia", { ascending: false }),
    cliente
      .from("pendientes")
      .select("id, tipo")
      .eq("estancia_id", estanciaId)
      .in("tipo", ["ecg", "rx_lesion", "rx_torax", "labs_prequirurgicos"])
      .eq("estado", "abierto")
      .order("id"),
  ]);
  const fallo = v.error ?? l.error ?? p.error;
  if (fallo) throw errorCenso(fallo);
  const valores: LaboratoriosVistos["valores"] = {};
  for (const x of l.data ?? [])
    for (const k of ["hb", "tp", "plaquetas", "glucosa", "tsh"] as const) {
      const valor = x[k];
      if (valor !== null) valores[k] ??= { id: x.id, valor: Number(valor) };
    }
  const abiertos = p.data ?? [];
  const labs = abiertos.find((x) => x.tipo === "labs_prequirurgicos");
  const pedidos = new Set<string>();
  if (abiertos.length) {
    const s = await cliente
      .from("pendiente_solicitudes")
      .select("pendiente_id")
      .in(
        "pendiente_id",
        abiertos.map((x) => x.id),
      )
      .is("deshecha_en", null)
      .is("contestada_en", null);
    if (s.error) throw errorCenso(s.error);
    for (const x of s.data ?? []) pedidos.add(x.pendiente_id);
  }
  const ultima = (tipo: "vpo" | "vpa") => {
    const x = v.data?.find((y) => y.tipo === tipo);
    return x ? { id: x.id, resultado: x.resultado, nota: x.nota } : null;
  };
  return {
    vpo: ultima("vpo"),
    vpa: ultima("vpa"),
    labs: { valores, pedido: labs ? (pedidos.has(labs.id) ? "pedidos" : "por_pedir") : null },
    estudios: abiertos.flatMap(({ id, tipo }) =>
      tipo === "labs_prequirurgicos"
        ? []
        : [{ id, tipo: tipo as EstudioAbierto["tipo"], pedido: pedidos.has(id) }],
    ),
  };
}

/** null: ya no está en el censo. Si no se pudo leer, lanza. `valoracion`: el pendiente que se contesta. `protocolo`: también lo suyo. */
export async function leerVigente(
  cliente: ClienteSupabase,
  estanciaId: string,
  valoracion: string | null = null,
  protocolo = false,
): Promise<Vigente | null> {
  if (!UUID.test(estanciaId)) return null;
  const pendiente = valoracion && UUID.test(valoracion) ? valoracion : null;
  const [e, p, a, v, d, q] = await Promise.all([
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
    protocolo ? leerProtocolo(cliente, estanciaId) : null,
  ]);
  const fallo = e.error ?? p.error ?? a.error ?? v?.error ?? d?.error;
  if (fallo) throw errorCenso(fallo);
  if (!e.data) return null;
  const x = e.data;
  const { cirugia, material } = cirugiaYMaterialVistos({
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
    ...q,
  };
}

/** ¿Se guardó esa actualización diaria, y es la última? Para no decirle a alguien que lo suyo lo cambió otra persona. */
export async function leerEnvioAnterior(
  cliente: ClienteSupabase,
  estanciaId: string,
  clave: string,
): Promise<EnvioAnterior> {
  if (!UUID.test(estanciaId) || !UUID.test(clave)) return null;
  const de = () =>
    cliente.from("pendiente_actualizaciones").select("id").eq("estancia_id", estanciaId);
  const [mia, ultima] = await Promise.all([
    de().eq("clave_idempotencia", clave).maybeSingle(),
    de().is("anulada_en", null).order("secuencia", { ascending: false }).limit(1),
  ]);
  const fallo = mia.error ?? ultima.error;
  if (fallo) throw errorCenso(fallo);
  if (!mia.data) return null;
  return ultima.data?.[0]?.id === mia.data.id ? "vigente" : "cambio";
}
