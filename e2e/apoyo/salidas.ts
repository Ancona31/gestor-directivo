import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/tipos/bd";
import { nssFicticio, type ServicioCenso } from "./censo";
import { dispositivoDe, psql } from "./supabase";

/** Pacientes ficticios en el estado que cada embudo de salida necesita (Supabase LOCAL). */
function bd() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

export interface OpcionesPaciente {
  nombre: string;
  cie10?: string;
  /** Complemento diagnóstico; por omisión, uno de radio distal (con el código por omisión). */
  complemento?: string;
  cama?: string;
  /** Estado manual después de ingresar (con su motivo si es "en evolución" o "alta demorada"). */
  estado?: "listo_para_alta" | "en_evolucion" | "alta_demorada";
  motivo?: string;
  /** Operado hace 2 h (cirugía realizada ligada a la estancia), con su sangrado. */
  operado?: { sangradoMl: number; procedimiento?: string };
  /** Pendientes rápidos abiertos. */
  pendientes?: ("rx_control" | "curacion")[];
  /** Quién lo ingresa (nombre del personal); por omisión, el residente de la prueba. */
  quien?: string;
}

export async function pacienteEn(s: ServicioCenso, o: OpcionesPaciente) {
  const cliente = await dispositivoDe(s.servicioId, o.quien ?? s.residente);
  const nss = nssFicticio();
  const r = sinError(
    await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: o.nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss,
      p_agregado: "1M1970OR",
      p_diagnostico_cie10: o.cie10 ?? "S52.5",
      p_diagnostico_texto: o.complemento ?? (o.cie10 ? null : "Fractura de radio distal izquierdo"),
      p_lado: "izquierdo",
      p_cama: o.cama ?? null,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string; paciente_id: string };
  const estanciaId = r.estancia_id;
  if (o.operado) {
    const ahora = Date.now();
    sinError(
      await bd()
        .from("cirugias")
        .insert({
          unidad_id: s.unidadId,
          servicio_id: s.servicioId,
          paciente_id: r.paciente_id,
          estancia_id: estanciaId,
          origen: "piso",
          estado: "realizada",
          diagnostico_cie10: o.cie10 ?? "S52.5",
          procedimiento_realizado_texto: o.operado.procedimiento ?? "Osteosíntesis de radio distal",
          cerrada_en: new Date(ahora - 2 * 3_600_000).toISOString(),
          cerrada_por: s.medicos[0].id,
          entrada_quirofano: new Date(ahora - 4 * 3_600_000).toISOString(),
          salida_quirofano: new Date(ahora - 2 * 3_600_000).toISOString(),
          sangrado_ml: o.operado.sangradoMl,
        } as never),
      "cirugía",
    );
  }
  if (o.estado)
    sinError(
      await cliente.schema("app").rpc("fn_cambiar_estado", {
        p_estancia: estanciaId,
        p_estado: o.estado,
        p_motivo: o.motivo ?? null,
      } as never),
      "estado",
    );
  for (const t of o.pendientes ?? [])
    sinError(
      await cliente
        .schema("app")
        .rpc("fn_crear_pendiente", { p_estancia: estanciaId, p_tipo: t } as never),
      "pendiente",
    );
  return { estanciaId, nss };
}

export async function estancia(id: string) {
  const { data } = await bd()
    .from("estancias")
    .select(
      "estado, estado_motivo, egreso_en, egreso_tipo, egreso_medio, egreso_destino, grave, grave_motivo, cama, envio_tercer_nivel, envio_tercer_nivel_folio, envio_tercer_nivel_destino",
    )
    .eq("id", id)
    .single();
  return data;
}

export async function pendientesAbiertos(id: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("tipo, descripcion")
    .eq("estancia_id", id)
    .eq("estado", "abierto");
  return data ?? [];
}

export async function actualizaciones(id: string) {
  const { data } = await bd()
    .from("pendiente_actualizaciones")
    .select("valor, texto")
    .eq("estancia_id", id);
  return data ?? [];
}

/**
 * Un estudio de imagen ficticio (un JPEG generado, sin datos de nadie) en la estancia: reserva con
 * la sesión del residente, sube el objeto y lo deja confirmado con la clave de servicio (como la
 * semilla de la ronda 3; en la app la confirmación la hace el servidor con su hash).
 */
export async function estudioFicticio(
  s: ServicioCenso,
  estanciaId: string,
  jpeg: Buffer,
  descripcion = "Muñeca izquierda AP",
) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const r = sinError(
    await cliente.schema("app").rpc("fn_reservar_adjunto", {
      p_estancia: estanciaId,
      p_tipo: "estudio",
      p_mime: "image/jpeg",
      p_bytes: jpeg.length,
      p_modalidad: "rx",
      p_descripcion: descripcion,
    } as never),
    "reserva",
  ) as unknown as { archivo_id: string; bucket: string; ruta: string };
  const b = bd();
  const subida = await b.storage
    .from(r.bucket)
    .upload(r.ruta, jpeg, { contentType: "image/jpeg", upsert: true });
  if (subida.error) throw new Error(`subida: ${subida.error.message}`);
  sinError(
    await b
      .from("archivos")
      .update({
        subido_en: new Date().toISOString(),
        sha256: `\\x${createHash("sha256").update(jpeg).digest("hex")}`,
      } as never)
      .eq("id", r.archivo_id)
      .select("id"),
    "confirmar",
  );
  return r.archivo_id;
}

/** La lista de unidades de destino que teclea el jefe (banderas.censo.unidades_destino). */
export function fijarUnidadesDestino(servicioId: string, unidades: string[]) {
  if (!/^[0-9a-f-]{36}$/.test(servicioId)) throw new Error("id inválido");
  const lista = JSON.stringify(unidades).replace(/'/g, "''");
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                         else banderas || '{"censo": {}}'::jsonb end,
                                    '{censo,unidades_destino}', '${lista}'::jsonb)
         where servicio_id = '${servicioId}'`);
}

/** Entregas de guardia registradas del servicio (la más reciente primero). */
export async function entregasDe(servicioId: string) {
  const { data } = await bd()
    .from("entregas_guardia")
    .select("entrega_por, recibe_id, pacientes, secciones")
    .eq("servicio_id", servicioId)
    .order("entregada_en", { ascending: false });
  return data ?? [];
}

/** Documentos de la estancia, con su título. */
export async function documentosDe(estanciaId: string) {
  const { data } = await bd()
    .from("adjuntos")
    .select("titulo, paginas")
    .eq("estancia_id", estanciaId)
    .eq("tipo", "documento");
  return (data ?? []) as unknown as { titulo: string; paginas: number }[];
}
