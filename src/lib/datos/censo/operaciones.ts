/**
 * Operaciones del censo: envoltorios tipados de las funciones app.fn_* (0016, 0042). Se llaman
 * con el cliente de la sesión del usuario (`clienteServidor()`): la base valida servicio,
 * ámbito y RLS; aquí solo se arma la llamada y se traduce el error (`ErrorCenso`).
 * Nunca con la clave de servicio.
 *
 * Idempotencia: las capturas que pueden repetirse por doble toque o reintento de red aceptan
 * una `clave` (UUID que la pantalla genera al abrir el formulario y conserva hasta guardar).
 */
import type { Database, Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ContextoLaboratorio,
  EstadoEstancia,
  Impedimento,
  ResultadoValoracion,
  SalidaOperado,
  TipoEgreso,
  TipoPendiente,
  TipoValoracion,
  ViaIngreso,
} from "@/lib/dominio/censo";
import type { MotivoSemaforo } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

type FuncionesApp = Database["app"]["Functions"];
type Fila<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Estancia = Fila<"estancias">;
export type Pendiente = Fila<"pendientes">;
export type Laboratorio = Fila<"laboratorios">;
export type Valoracion = Fila<"valoraciones">;
export type ActualizacionDiaria = Fila<"pendiente_actualizaciones">;

/** Llama una función de app y devuelve sus datos o lanza ErrorCenso. */
async function llamar<N extends keyof FuncionesApp>(
  cliente: ClienteSupabase,
  nombre: N,
  args: FuncionesApp[N]["Args"],
): Promise<FuncionesApp[N]["Returns"]> {
  // El genérico de rpc no se deja indexar por un nombre variable; los tipos de entrada y
  // salida los fija la firma de esta función.
  const rpc = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string } | null;
  }>;
  const { data, error } = await rpc.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data as FuncionesApp[N]["Returns"];
}

const sinVacios = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;

// ── Ingreso ────────────────────────────────────────────────────────────────────
export interface DatosIngreso {
  /** UUID generado al abrir el formulario; repetir el envío no duplica. */
  clave: string;
  nombre: string;
  via: ViaIngreso;
  /** 10 dígitos, u 11 con el verificador. */
  nss: string;
  agregado: string;
  diagnosticoCie10?: string;
  diagnosticoTexto?: string;
  /** Vacío = en espera de asignación. */
  cama?: string;
  /** Solo vía "otro_servicio": servicio de origen y cama ajena. */
  viaDetalle?: string;
  curp?: string;
  sexo?: "M" | "F";
  fechaNacimiento?: string;
  edad?: number;
  ingresoEn?: string;
  comorbilidades?: string[];
  comorbilidadOtra?: string;
  alergias?: string[];
  sinAlergiasConocidas?: boolean;
  anticoagulante?: boolean;
  anticoagulanteDetalle?: string;
  tipoSangre?: string;
  telefono?: string;
  estudiosImagen?: ("radiografia" | "tac" | "rm")[];
  grave?: boolean;
  graveMotivo?: string;
  envioTercerNivel?: { fecha?: string; folio?: string };
  /** Consulta externa: el médico de base que lo mandó programar. */
  medicoTratanteId?: string;
  /** Lo que ya traía (se captura en seguida con app.fn_completar_ingreso). */
  labs?: {
    hb?: number;
    tpSeg?: number;
    plaquetas?: number;
    glucosa?: number;
    tsh?: number;
    tomadosEn?: string;
  };
  /** Lo que ya tiene del protocolo. */
  protocolo?: ("labs" | "ecg" | "rx_torax")[];
  impedimentos?: Impedimento[];
}

export interface ResultadoIngreso {
  estanciaId: string;
  pacienteId: string;
  /** creada · repetida (mismo envío) · ya_internado (la persona ya estaba en el censo). */
  resultado: "creada" | "repetida" | "ya_internado";
  medicoTratanteId: string | null;
  reingreso: { deId: string; dias: number } | null;
  /** Estado y semáforo tras completar el ingreso (null si no se completó nada). */
  completado: { estado: EstadoEstancia; color: string; motivos: MotivoSemaforo[] } | null;
}

/**
 * Ingreso al censo por cualquier vía. Obligatorios: nombre, diagnóstico (CIE-10 o texto), NSS y
 * agregado. La base asigna el médico tratante por rol y crea los pendientes automáticos.
 * Dos llamadas, cada una idempotente: el ingreso y lo que ya traía. Si la segunda falla, el
 * paciente ya quedó en el censo y el error se lanza para que la pantalla lo reintente.
 */
export async function ingresarPaciente(
  cliente: ClienteSupabase,
  d: DatosIngreso,
): Promise<ResultadoIngreso> {
  const r = (await llamar(
    cliente,
    "fn_ingresar_paciente",
    sinVacios({
      p_clave_idempotencia: d.clave,
      p_nombre_completo: d.nombre,
      p_via_ingreso: d.via,
      p_nss: d.nss,
      p_agregado: d.agregado,
      p_diagnostico_cie10: d.diagnosticoCie10,
      p_diagnostico_texto: d.diagnosticoTexto,
      p_cama: d.cama,
      p_via_ingreso_detalle: d.viaDetalle,
      p_curp: d.curp,
      p_sexo: d.sexo,
      p_fecha_nacimiento: d.fechaNacimiento,
      p_edad_al_ingreso: d.edad,
      p_ingreso_en: d.ingresoEn,
      p_comorbilidades: d.comorbilidades,
      p_comorbilidad_otra: d.comorbilidadOtra,
      p_alergias: d.alergias,
      p_sin_alergias_conocidas: d.sinAlergiasConocidas,
      p_anticoagulante: d.anticoagulante,
      p_anticoagulante_detalle: d.anticoagulanteDetalle,
      p_tipo_sangre: d.tipoSangre,
      p_telefono: d.telefono,
      p_estudios_imagen: d.estudiosImagen,
      p_grave: d.grave,
      p_grave_motivo: d.graveMotivo,
      p_envio_tercer_nivel: d.envioTercerNivel ? true : undefined,
      p_envio_tercer_nivel_en: d.envioTercerNivel?.fecha,
      p_envio_tercer_nivel_folio: d.envioTercerNivel?.folio,
      p_medico_tratante_id: d.medicoTratanteId,
    }),
  )) as unknown as {
    estancia_id: string;
    paciente_id: string;
    resultado: ResultadoIngreso["resultado"];
    medico_tratante_id: string | null;
    reingreso_de_id: string | null;
    reingreso_dias: number | null;
  };

  const hayQueCompletar =
    r.resultado !== "ya_internado" &&
    (d.labs !== undefined || (d.protocolo?.length ?? 0) > 0 || d.impedimentos !== undefined);
  let completado: ResultadoIngreso["completado"] = null;
  if (hayQueCompletar) {
    const c = (await llamar(
      cliente,
      "fn_completar_ingreso",
      sinVacios({
        p_estancia: r.estancia_id,
        p_hb: d.labs?.hb,
        p_tp_seg: d.labs?.tpSeg,
        p_plaquetas: d.labs?.plaquetas,
        p_glucosa: d.labs?.glucosa,
        p_tsh: d.labs?.tsh,
        p_labs_tomados_en: d.labs?.tomadosEn,
        p_protocolo: d.protocolo,
        p_impedimentos: d.impedimentos,
      }),
    )) as unknown as {
      estado: EstadoEstancia;
      semaforo: { color: string; motivos: MotivoSemaforo[] };
    };
    completado = { estado: c.estado, color: c.semaforo.color, motivos: c.semaforo.motivos };
  }
  return {
    estanciaId: r.estancia_id,
    pacienteId: r.paciente_id,
    resultado: r.resultado,
    medicoTratanteId: r.medico_tratante_id,
    reingreso: r.reingreso_de_id ? { deId: r.reingreso_de_id, dias: r.reingreso_dias ?? 0 } : null,
    completado,
  };
}

// ── Médico tratante ────────────────────────────────────────────────────────────
/** Siguiente del rol para quien quedó sin médico (idempotente). */
export async function asignarTratantePorRol(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<Estancia> {
  return llamar(cliente, "fn_asignar_tratante_rol", { p_estancia: estanciaId });
}

/** Solo el jefe; no mueve el rol. */
export async function reasignarTratante(
  cliente: ClienteSupabase,
  estanciaId: string,
  medicoId: string,
): Promise<Estancia> {
  return llamar(cliente, "fn_reasignar_medico_tratante", {
    p_estancia: estanciaId,
    p_medico: medicoId,
  });
}

// ── Estado, grave, impedimentos ────────────────────────────────────────────────
/**
 * Cualquier regreso está permitido (queda en el historial). "Recién ingresado" y "listo para
 * programar" los decide el semáforo. "Alta demorada" exige la causa. `version`: la leída
 * (falla con conflicto_version si alguien cambió al paciente).
 */
export async function cambiarEstado(
  cliente: ClienteSupabase,
  estanciaId: string,
  estado: EstadoEstancia,
  opciones: { motivo?: string; version?: number } = {},
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_cambiar_estado",
    sinVacios({
      p_estancia: estanciaId,
      p_estado: estado,
      p_motivo: opciones.motivo,
      p_version: opciones.version,
    }),
  );
}

export async function marcarAltaDemorada(
  cliente: ClienteSupabase,
  estanciaId: string,
  causa: string,
  version?: number,
): Promise<Estancia> {
  return cambiarEstado(cliente, estanciaId, "alta_demorada", { motivo: causa, version });
}

export async function marcarGrave(
  cliente: ClienteSupabase,
  estanciaId: string,
  grave: boolean,
  motivo?: string,
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_marcar_grave",
    sinVacios({ p_estancia: estanciaId, p_grave: grave, p_motivo: motivo }),
  );
}

export async function marcarImpedimentos(
  cliente: ClienteSupabase,
  estanciaId: string,
  impedimentos: Impedimento[],
): Promise<Estancia> {
  return llamar(cliente, "fn_marcar_impedimentos", {
    p_estancia: estanciaId,
    p_impedimentos: impedimentos,
  });
}

// ── Laboratorios ───────────────────────────────────────────────────────────────
export interface CapturaLabs {
  hb?: number;
  tpSeg?: number;
  plaquetas?: number;
  glucosa?: number;
  tsh?: number;
  /** ISO; por omisión, ahora. */
  tomadoEn?: string;
  /** Por omisión: posquirúrgico si hay cirugía realizada antes de la toma. */
  contexto?: ContextoLaboratorio;
  cirugiaId?: string;
  clave?: string;
}

export interface ResultadoLabs {
  laboratorioId: string;
  repetido: boolean;
  contexto: ContextoLaboratorio;
  cirugiaId: string | null;
  /** Avisos que mandó la base (nueva = se notificó ahora; false = ya se había avisado). */
  alertas: { clave: "hb_posquirurgica_baja" | "valorar_transfusion"; nueva: boolean }[];
}

export async function capturarLaboratorios(
  cliente: ClienteSupabase,
  estanciaId: string,
  c: CapturaLabs,
): Promise<ResultadoLabs> {
  const r = (await llamar(
    cliente,
    "fn_capturar_laboratorios",
    sinVacios({
      p_estancia: estanciaId,
      p_hb: c.hb,
      p_tp_seg: c.tpSeg,
      p_plaquetas: c.plaquetas,
      p_glucosa: c.glucosa,
      p_tsh: c.tsh,
      p_tomado_en: c.tomadoEn,
      p_contexto: c.contexto,
      p_cirugia: c.cirugiaId,
      p_clave_idempotencia: c.clave,
    }),
  )) as unknown as {
    laboratorio_id: string;
    repetido: boolean;
    contexto: ContextoLaboratorio;
    cirugia_id: string | null;
    alertas: ResultadoLabs["alertas"];
  };
  return {
    laboratorioId: r.laboratorio_id,
    repetido: r.repetido,
    contexto: r.contexto,
    cirugiaId: r.cirugia_id,
    alertas: r.alertas,
  };
}

export async function anularLaboratorio(
  cliente: ClienteSupabase,
  laboratorioId: string,
  motivo?: string,
): Promise<Laboratorio> {
  return llamar(
    cliente,
    "fn_anular_laboratorio",
    sinVacios({ p_laboratorio: laboratorioId, p_motivo: motivo }),
  );
}

// ── Valoraciones VPO / VPA ─────────────────────────────────────────────────────
export async function capturarValoracion(
  cliente: ClienteSupabase,
  estanciaId: string,
  v: {
    tipo: TipoValoracion;
    resultado: ResultadoValoracion;
    fecha?: string;
    riesgo?: string;
    nota?: string;
    clave?: string;
  },
): Promise<Valoracion> {
  return llamar(
    cliente,
    "fn_capturar_valoracion",
    sinVacios({
      p_estancia: estanciaId,
      p_tipo: v.tipo,
      p_resultado: v.resultado,
      p_fecha: v.fecha,
      p_riesgo: v.riesgo,
      p_nota: v.nota,
      p_clave_idempotencia: v.clave,
    }),
  );
}

export async function anularValoracion(
  cliente: ClienteSupabase,
  valoracionId: string,
  motivo?: string,
): Promise<Valoracion> {
  return llamar(
    cliente,
    "fn_anular_valoracion",
    sinVacios({ p_valoracion: valoracionId, p_motivo: motivo }),
  );
}

// ── Pendientes ─────────────────────────────────────────────────────────────────
/** Pendiente rápido (idempotente: si ya hay uno abierto igual, devuelve ese). */
export async function crearPendiente(
  cliente: ClienteSupabase,
  estanciaId: string,
  tipo: TipoPendiente,
  opciones: { descripcion?: string; datos?: Record<string, Json> } = {},
): Promise<Pendiente> {
  return llamar(
    cliente,
    "fn_crear_pendiente",
    sinVacios({
      p_estancia: estanciaId,
      p_tipo: tipo,
      p_descripcion: opciones.descripcion,
      p_datos: opciones.datos,
    }),
  );
}

/** Resolver con un toque; devuelve el encadenado ("¿ya se tomaron?") si se abrió o sigue abierto. */
export async function resolverPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  nota?: string,
): Promise<{ pendiente: Pendiente; siguiente: Pendiente | null }> {
  return (await llamar(
    cliente,
    "fn_resolver_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_nota: nota }),
  )) as unknown as {
    pendiente: Pendiente;
    siguiente: Pendiente | null;
  };
}

export async function cancelarPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  motivo?: string,
): Promise<Pendiente> {
  return llamar(
    cliente,
    "fn_cancelar_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_motivo: motivo }),
  );
}

// ── Tercer nivel, otro servicio, actualización diaria ──────────────────────────
export async function registrarEnvioTercerNivel(
  cliente: ClienteSupabase,
  estanciaId: string,
  envio: { fecha?: string; folio?: string } | null,
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_envio_tercer_nivel",
    sinVacios({
      p_estancia: estanciaId,
      p_enviar: envio !== null,
      p_fecha: envio?.fecha,
      p_folio: envio?.folio,
    }),
  );
}

export async function marcarACargoDeOtroServicio(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo: string,
  servicio?: string,
): Promise<{ pendiente: Pendiente; estado: EstadoEstancia; version: number }> {
  return (await llamar(
    cliente,
    "fn_a_cargo_otro_servicio",
    sinVacios({ p_estancia: estanciaId, p_motivo: motivo, p_servicio: servicio }),
  )) as unknown as { pendiente: Pendiente; estado: EstadoEstancia; version: number };
}

export async function registrarActualizacionDiaria(
  cliente: ClienteSupabase,
  pendienteId: string,
  texto: string,
  clave?: string,
): Promise<ActualizacionDiaria> {
  return llamar(
    cliente,
    "fn_actualizacion_diaria",
    sinVacios({ p_pendiente: pendienteId, p_texto: texto, p_clave_idempotencia: clave }),
  );
}

// ── Salida del operado ─────────────────────────────────────────────────────────
export async function marcarSalidaOperado(
  cliente: ClienteSupabase,
  estanciaId: string,
  salida: SalidaOperado,
  opciones: { motivo?: string; cirugiaId?: string } = {},
): Promise<{
  estado: EstadoEstancia;
  prealtaHasta: string | null;
  sugerirHb: boolean;
  cirugiaId: string;
}> {
  const r = (await llamar(
    cliente,
    "fn_salida_operado",
    sinVacios({
      p_estancia: estanciaId,
      p_salida: salida,
      p_motivo: opciones.motivo,
      p_cirugia: opciones.cirugiaId,
    }),
  )) as unknown as {
    estado: EstadoEstancia;
    prealta_hasta: string | null;
    sugerir_hb: boolean;
    cirugia_id: string;
  };
  return {
    estado: r.estado,
    prealtaHasta: r.prealta_hasta,
    sugerirHb: r.sugerir_hb,
    cirugiaId: r.cirugia_id,
  };
}

// ── Cama ───────────────────────────────────────────────────────────────────────
/** cama null o "" = en espera. Ocupada: lanza cama_ocupada, salvo `intercambiar`. */
export async function cambiarCama(
  cliente: ClienteSupabase,
  estanciaId: string,
  cama: string | null,
  opciones: { intercambiar?: boolean; version?: number } = {},
): Promise<{ cama: string | null; intercambiadaCon: string | null; camaDeLaOtra: string | null }> {
  const r = (await llamar(
    cliente,
    "fn_cambiar_cama",
    sinVacios({
      p_estancia: estanciaId,
      p_cama: cama ?? "",
      p_intercambiar: opciones.intercambiar,
      p_version: opciones.version,
    }),
  )) as unknown as {
    cama: string | null;
    intercambiada_con: string | null;
    cama_de_la_otra: string | null;
  };
  return { cama: r.cama, intercambiadaCon: r.intercambiada_con, camaDeLaOtra: r.cama_de_la_otra };
}

// ── Egreso ─────────────────────────────────────────────────────────────────────
/** Alta, defunción, traslado o alta voluntaria. Repetir con el mismo tipo no hace nada. */
export async function egresar(
  cliente: ClienteSupabase,
  estanciaId: string,
  tipo: TipoEgreso,
): Promise<Estancia> {
  return llamar(cliente, "fn_egresar", { p_estancia: estanciaId, p_tipo: tipo });
}

/** Cualquiera hasta el siguiente corte de las 07:00; después solo el jefe y con motivo. */
export async function deshacerEgreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo?: string,
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_deshacer_egreso",
    sinVacios({ p_estancia: estanciaId, p_motivo: motivo }),
  );
}
