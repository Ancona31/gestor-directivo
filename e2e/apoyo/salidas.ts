import { createHash, randomUUID } from "node:crypto";
import { nssFicticio, type ServicioCenso } from "./censo";
import { dispositivoDe, psql, clienteDePruebas } from "./supabase";

/** Pacientes ficticios en el estado que cada embudo de salida necesita (Supabase LOCAL). */
function bd() {
  return clienteDePruebas();
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

export interface OpcionesPaciente {
  nombre: string;
  cie10?: string;
  /**
   * Complemento diagnóstico (obligatorio al ingresar, 1127); por omisión, uno de radio distal con
   * el código por omisión y uno genérico si se da otro código.
   */
  complemento?: string;
  cama?: string;
  /**
   * Estado después de ingresar, por sus acciones (0422): listo para alta con «Ya puede irse»; alta
   * demorada además con su causa (`motivo`); en evolución con su motivo.
   */
  estado?: "listo_para_alta" | "en_evolucion" | "alta_demorada";
  motivo?: string;
  /** Operado hace 2 h (cirugía realizada ligada a la estancia), con su sangrado. */
  operado?: { sangradoMl: number; procedimiento?: string };
  /** Pendientes rápidos abiertos. */
  pendientes?: ("rx_control" | "rx_lesion" | "curacion")[];
  /** Quién lo ingresa (nombre del personal); por omisión, el residente de la prueba. */
  quien?: string;
  /** Vía "de otro servicio" (0151): su cama es la de ese servicio (o ninguna). */
  otroServicio?: { servicio: string; motivo?: string; porDefinir?: boolean };
  /** Con protocolo prequirúrgico (por omisión, sin protocolo). */
  protocolo?: boolean;
  /** Ingresó hace estas horas (por omisión, ahora). */
  ingresoHaceHoras?: number;
  /** Ingresó en este instante (ISO); p. ej. `enLaEntrega(…)` para que salga en la entrega. */
  ingresoEn?: string;
}

export async function pacienteEn(s: ServicioCenso, o: OpcionesPaciente) {
  const cliente = await dispositivoDe(s.servicioId, o.quien ?? s.residente);
  const nss = nssFicticio();
  const r = sinError(
    await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: o.nombre,
      p_via_ingreso: o.otroServicio ? "otro_servicio" : "urgencias",
      p_via_ingreso_detalle: o.otroServicio?.servicio ?? null,
      p_nss: nss,
      p_agregado: "1M1970OR",
      p_diagnostico_cie10: o.cie10 ?? "S52.5",
      p_diagnostico_texto:
        o.complemento ?? (o.cie10 ? "Fractura de prueba" : "Fractura de radio distal izquierdo"),
      p_lado: "izquierdo",
      p_cama: o.cama ?? null,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: o.protocolo ?? false,
      p_ingreso_en:
        o.ingresoEn ??
        (o.ingresoHaceHoras
          ? new Date(Date.now() - o.ingresoHaceHoras * 3_600_000).toISOString()
          : null),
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
  // Los estados ya no se fijan a mano (0422): «listo para alta» nace de «Ya puede irse» en la
  // actualización diaria; la alta demorada, de anotar su causa a quien ya podía irse.
  if (o.estado === "listo_para_alta" || o.estado === "alta_demorada")
    sinError(
      await cliente.schema("app").rpc("fn_actualizacion_diaria", {
        p_estancia: estanciaId,
        p_valor: "puede_irse",
      } as never),
      "ya puede irse",
    );
  if (o.estado === "en_evolucion" || o.estado === "alta_demorada")
    sinError(
      await cliente.schema("app").rpc("fn_cambiar_estado", {
        p_estancia: estanciaId,
        p_estado: o.estado,
        p_motivo: o.motivo ?? null,
      } as never),
      "estado",
    );
  if (o.otroServicio?.motivo)
    sinError(
      await cliente.schema("app").rpc("fn_a_cargo_otro_servicio", {
        p_estancia: estanciaId,
        p_motivo: o.otroServicio.motivo,
        p_servicio: o.otroServicio.servicio,
      } as never),
      "a cargo",
    );
  if (o.otroServicio?.porDefinir)
    sinError(
      await cliente.schema("app").rpc("fn_crear_pendiente", {
        p_estancia: estanciaId,
        p_tipo: "preguntar_cirugia",
      } as never),
      "pregunta",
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

/**
 * Protocolo prequirúrgico completo: laboratorios de hoy, VPO y VPA aptas, y ECG, radiografía de
 * la lesión y tele de tórax hechos. Con esto nace solo "Programar cirugía" (0152).
 */
export async function completarProtocolo(s: ServicioCenso, estanciaId: string) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  sinError(
    await cliente.schema("app").rpc("fn_capturar_laboratorios", {
      p_estancia: estanciaId,
      p_hb: 13.1,
      p_tp_seg: 12,
      p_plaquetas: 240000,
      p_tomado_en: new Date().toISOString(),
    } as never),
    "laboratorios",
  );
  // Mayor de 45: VPO y VPA aptas.
  for (const tipo of ["vpo", "vpa"])
    sinError(
      await cliente.schema("app").rpc("fn_capturar_valoracion", {
        p_estancia: estanciaId,
        p_tipo: tipo,
        p_resultado: "apto",
      } as never),
      tipo,
    );
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const { data } = await bd()
      .from("pendientes")
      .select("id, tipo")
      .eq("estancia_id", estanciaId)
      .eq("estado", "abierto")
      .in("tipo", ["labs_prequirurgicos", "labs_tomados", "ecg", "rx_lesion", "rx_torax"]);
    for (const p of data ?? [])
      sinError(
        await cliente
          .schema("app")
          .rpc("fn_decidir_pendiente", { p_pendiente: p.id, p_decision: "hecho" } as never),
        "pendiente",
      );
  }
}

/** Catálogo de camas censables del servicio (las libres se ofrecen en un toque). */
export async function camasDelCatalogo(s: ServicioCenso, camas: string[]) {
  sinError(
    await bd()
      .from("camas")
      .insert(
        camas.map((identificador, i) => ({
          unidad_id: s.unidadId,
          servicio_id: s.servicioId,
          identificador,
          orden: i + 1,
        })) as never,
      )
      .select("id"),
    "camas",
  );
}

export async function estancia(id: string) {
  const { data } = await bd()
    .from("estancias")
    .select(
      "estado, estado_motivo, egreso_en, egreso_capturado_en, egreso_registrado_despues, egreso_tipo, egreso_medio, egreso_destino, grave, grave_motivo, cama, cama_ajena, requiere_protocolo, envio_tercer_nivel, envio_tercer_nivel_folio, envio_tercer_nivel_destino",
    )
    .eq("id", id)
    .single();
  return data;
}

export async function pendientesAbiertos(id: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("id, tipo, descripcion, datos, creado_en")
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
  /** Ligado a un pendiente de imagen con su vista (1129): la foto del estudio de la lesión o del resultado. */
  liga?: { pendienteId: string; vista?: "ap" | "lateral" },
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
      ...(liga ? { p_pendiente: liga.pendienteId } : {}),
      ...(liga?.vista ? { p_vista: liga.vista } : {}),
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

/**
 * El resultado posquirúrgico de un paciente ya internado con sus fotos (1129), como lo deja el
 * cierre de Quirófano: el «Estudio de imagen» del resultado y una foto ficticia por vista, cerrado
 * con ellas. Con la sesión del residente (la base toma el servicio de la sesión).
 */
export async function resultadoFicticio(
  s: ServicioCenso,
  estanciaId: string,
  jpeg: Buffer,
  vistas: readonly ("ap" | "lateral")[] = ["ap", "lateral"],
) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const p = sinError(
    await cliente.schema("app").rpc("fn_preparar_estudio_de_imagen", {
      p_tipo: "rx_control",
      p_estancia: estanciaId,
    } as never),
    "preparar",
  ) as unknown as { pendiente_id: string };
  for (const vista of vistas)
    await estudioFicticio(s, estanciaId, jpeg, `Resultado ${vista}`, {
      pendienteId: p.pendiente_id,
      vista,
    });
  sinError(
    await cliente.schema("app").rpc("fn_cerrar_estudio_de_imagen", {
      p_pendiente: p.pendiente_id,
      p_decision: "fotos",
    } as never),
    "cerrar",
  );
  return p.pendiente_id;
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
    .select("entrega_por, recibe_id, guardia_entrega_id, guardia_recibe_id, pacientes, secciones")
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
