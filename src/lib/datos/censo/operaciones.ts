/**
 * Operaciones del censo: envoltorios tipados de las funciones app.fn_* (0016, 0042). Se llaman
 * con el cliente de la sesión del usuario (`clienteServidor()`): la base valida servicio,
 * ámbito y RLS; aquí solo se arma la llamada y se traduce el error (`ErrorCenso`).
 * Nunca con la clave de servicio.
 *
 * Idempotencia: las capturas que pueden repetirse por doble toque o reintento de red aceptan
 * una `clave` (UUID que la pantalla genera al abrir el formulario y conserva hasta guardar).
 */
import type { MotivoSinProtocolo } from "@/lib/dominio/censo/sin-protocolo";
import type { MotivoSinCirugia } from "@/lib/dominio/censo/salidas";
import type {
  CirugiaDelPlan,
  CirugiaDeRegreso,
  CirugiaQuitada,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import { cirugiaParaLaBase, quitadasDe, regresadasDe } from "./egreso-con-cirugia";
import type { Database, Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { graveVistoValido, vistoDelEmbudoValido } from "@/lib/dominio/censo";
import type { Visto } from "@/lib/dominio/guardado";
import type {
  AntecedenteVisto,
  ContextoLaboratorio,
  EstadoEstancia,
  Impedimento,
  MotivoCorregido,
  PreguntaAntecedente,
  ResultadoValoracion,
  SalidaOperado,
  TipoEgreso,
  TipoPendiente,
  TipoValoracion,
  ViaIngreso,
  ValorActualizacion,
  MedioEgreso,
  DecisionPendiente,
  MotivoAnulacion,
  TareaPreparacion,
  VigilarEntrega,
} from "@/lib/dominio/censo";
import type {
  CamaVista,
  EstadoVisto,
  GraveVisto,
  CirugiaYMaterialVistos,
  MotivoDetencion,
  MotivoSemaforo,
  MotivoProtocolo,
  ProgramarDirecto,
} from "@/lib/dominio/censo";
import {
  propuestaDesdeBase,
  type ProtocoloPropuesto,
  type RenglonTipo,
} from "@/lib/dominio/censo/protocolo-inicio";
import { conUnReintento } from "@/lib/datos/errores";
import { ErrorCenso, errorCenso, sinRespuestaDeLaBase } from "./errores";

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
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await conUnReintento(() => rpc.call(cliente.schema("app"), nombre, args));
  if (error) throw errorCenso(error);
  return data as FuncionesApp[N]["Returns"];
}

/** Lo que se veía al guardar (`vistoDelEmbudoValido`): la base no guarda si otra persona lo cambió. Sin él, no compara (1459). */
export type VistoParaLaBase = Record<string, unknown>;
/** Lo visto tal como llega de quien llama, con la forma que conoce la base. */
export const loVisto = (x: unknown) => vistoDelEmbudoValido(x) as unknown as Json | undefined;
/** Lo del embudo y si estaba grave. */
const vistoDeLaSalida = (x: unknown) => {
  const v = { ...vistoDelEmbudoValido(x), ...graveVistoValido(x) };
  return Object.keys(v).length ? (v as unknown as Json) : undefined;
};

const sinVacios = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;

// ── Ingreso ────────────────────────────────────────────────────────────────────
export interface DatosIngreso {
  /** UUID generado al abrir el formulario; repetir el envío no duplica. */
  clave: string;
  nombre: string;
  /**
   * Paciente que ya existe: su nombre guardado solo cambia si quien ingresa lo corrigió a propósito
   * («Corregir el nombre»); sin esto, manda el guardado y `nombre` se ignora.
   */
  corregirNombre?: boolean;
  /**
   * De otro servicio que pasa a cargo de Ortopedia en una cama NUEVA de Ortopedia (0558): `cama` es
   * propia (se valida: única, del catálogo o escrita). Sin esto, su cama es la del otro servicio.
   */
  camaPropia?: boolean;
  /**
   * Paciente que ya existe y cuyo agregado cambió (p. ej. de régimen): su agregado guardado
   * (`agregado`) pasa a ser este, a propósito («Actualizar el agregado» del resumen), antes de
   * ingresarlo. Sin esto nunca se toca el agregado guardado.
   */
  agregadoNuevo?: string;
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
  /**
   * Consulta externa: el médico de base que lo mandó programar. Posquirúrgico: cambio manual del
   * tratante, o el TITULAR cuando `suplencia` (el cirujano operó en su lugar).
   */
  medicoTratanteId?: string;
  /** Lado, obligatorio cuando el CIE-10 lo admite (cat_diagnosticos.admite_lado). */
  lado?: "derecho" | "izquierdo" | "bilateral" | "no_aplica";
  /** ¿Requiere protocolo prequirúrgico? Sin respuesta vale la sugerencia de la vía (protocoloSugerido). */
  requiereProtocolo?: boolean;
  /** Posquirúrgico: la cirugía de la que viene (el tratante es su cirujano). */
  cirugiaId?: string;
  /** Posquirúrgico sin cirugía registrada (urgencia sin programar): quién operó. */
  cirujanoId?: string;
  /** Posquirúrgico: el cirujano suplió al titular (`medicoTratanteId`). */
  suplencia?: boolean;
  /** Para la entrega de guardia: qué se le hizo (inmovilización…) y qué tratamiento requiere. */
  manejoInicial?: string;
  tratamientoRequerido?: string;
  /** Posquirúrgico: pedir Hb de control y laboratorios especiales (tiempos, enzimas, otro). */
  pedirHbPosquirurgica?: boolean;
  labsEspeciales?: string[];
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
  protocolo?: ("labs" | "ecg" | "rx_lesion" | "rx_torax")[];
  /** @deprecated Ronda 2: se ignora (TCE, derrame pleural… son motivos de gravedad). */
  impedimentos?: Impedimento[];
}

export interface ResultadoIngreso {
  estanciaId: string;
  pacienteId: string;
  /** creada · repetida (mismo envío) · ya_internado (la persona ya estaba en el censo). */
  resultado: "creada" | "repetida" | "ya_internado";
  medicoTratanteId: string | null;
  reingreso: { deId: string; dias: number } | null;
  requiereProtocolo: boolean;
  estado: EstadoEstancia;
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
  // Cambio deliberado del agregado del paciente guardado: con la misma clave del ingreso (cada
  // tabla la guarda por servicio), así un reintento no lo repite. Después se ingresa con el nuevo.
  if (d.agregadoNuevo) {
    await llamar(cliente, "fn_actualizar_agregado", {
      p_clave_idempotencia: d.clave,
      p_nss: d.nss,
      p_agregado: d.agregado,
      p_agregado_nuevo: d.agregadoNuevo,
    });
  }
  const r = (await llamar(
    cliente,
    "fn_ingresar_paciente",
    sinVacios({
      p_clave_idempotencia: d.clave,
      p_nombre_completo: d.nombre,
      p_via_ingreso: d.via,
      p_nss: d.nss,
      p_agregado: d.agregadoNuevo ?? d.agregado,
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
      p_lado: d.lado,
      p_requiere_protocolo: d.requiereProtocolo,
      p_cirugia_id: d.cirugiaId,
      p_cirujano_id: d.cirujanoId,
      p_tratante_suplido: d.suplencia,
      p_manejo_inicial: d.manejoInicial,
      p_tratamiento_requerido: d.tratamientoRequerido,
      p_sin_contestar: sinContestar(d),
      p_corregir_nombre: d.corregirNombre ? true : undefined,
      p_cama_propia: d.camaPropia ? true : undefined,
    }),
  )) as unknown as {
    estancia_id: string;
    paciente_id: string;
    resultado: ResultadoIngreso["resultado"];
    medico_tratante_id: string | null;
    reingreso_de_id: string | null;
    reingreso_dias: number | null;
    requiere_protocolo: boolean;
    estado: EstadoEstancia;
  };

  const hayQueCompletar =
    r.resultado !== "ya_internado" &&
    (d.labs !== undefined ||
      (d.protocolo?.length ?? 0) > 0 ||
      d.impedimentos !== undefined ||
      d.pedirHbPosquirurgica === true ||
      (d.labsEspeciales?.length ?? 0) > 0);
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
        p_pedir_hb_posquirurgica: d.pedirHbPosquirurgica,
        p_labs_especiales: d.labsEspeciales,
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
    requiereProtocolo: r.requiere_protocolo,
    estado: completado?.estado ?? r.estado,
    completado,
  };
}

/**
 * Lo que el ingreso saltó con "Ir al resumen" (pregunta no contestada: campo ausente). La base
 * lo deja como pendiente "preguntar …".
 */
export function sinContestar(
  d: Pick<DatosIngreso, "comorbilidades" | "alergias" | "sinAlergiasConocidas" | "anticoagulante">,
) {
  const faltan: ("cronicas" | "alergias" | "anticoagulante")[] = [];
  if (d.comorbilidades === undefined) faltan.push("cronicas");
  if (d.alergias === undefined && d.sinAlergiasConocidas === undefined) faltan.push("alergias");
  if (d.anticoagulante === undefined) faltan.push("anticoagulante");
  return faltan;
}

/** Cambiar después si requiere protocolo prequirúrgico (crea o cancela sus pendientes). */
export async function cambiarRequiereProtocolo(
  cliente: ClienteSupabase,
  estanciaId: string,
  requiere: boolean,
): Promise<Estancia> {
  return llamar(cliente, "fn_requiere_protocolo", { p_estancia: estanciaId, p_requiere: requiere });
}

// ── Médico tratante ────────────────────────────────────────────────────────────
/** Siguiente del rol para quien quedó sin médico (idempotente). */
export async function asignarTratantePorRol(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<Estancia> {
  return llamar(cliente, "fn_asignar_tratante_rol", { p_estancia: estanciaId });
}

/**
 * No mueve el rol. Vacío, lo elige cualquiera que captura con su nombre; cambiar uno ya puesto es
 * solo del jefe (1243: P0001 para los demás, también si alguien se adelantó o se repite el mismo).
 */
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
export interface OpcionesDeEstado {
  motivo?: string;
  version?: number;
  /** El estado como se veía al abrir (1419). `deshace`: es lo que dejó quien deshace; solo se regresa si lo último es suyo. */
  visto?: { estado: EstadoVisto; deshace?: true };
  /** «Se va sin operarse» en el mismo guardado: cierra su protocolo con este motivo, o no cambia nada (1419). */
  sinCirugia?: MotivoSinCirugia;
}
export async function cambiarEstado(
  cliente: ClienteSupabase,
  estanciaId: string,
  estado: EstadoEstancia,
  opciones: OpcionesDeEstado = {},
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_cambiar_estado",
    sinVacios({
      p_estancia: estanciaId,
      p_estado: estado,
      p_motivo: opciones.motivo,
      p_version: opciones.version,
      p_visto: opciones.visto as unknown as Json | undefined,
      p_sin_cirugia: opciones.sinCirugia,
    }),
  );
}

/**
 * «¿Por qué se va sin operarse?» (candado de alta, 0421): cierra el protocolo prequirúrgico como
 * «ya no aplica» con ese motivo (quién y cuándo quedan en cada pendiente) y deja de pedirlo. Si no
 * hay protocolo pendiente, no cambia nada (`cerrados` = 0).
 */
export async function seVaSinOperarse(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo: MotivoSinCirugia,
): Promise<{ cerrados: number; estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_se_va_sin_operarse", {
    p_estancia: estanciaId,
    p_motivo: motivo,
  })) as unknown as { cerrados: number; estado: EstadoEstancia };
  return { cerrados: Number(r.cerrados), estado: r.estado };
}

/** Deshace lo anterior: reabre esos pendientes y vuelve a «recién ingresado». */
export async function deshacerSinOperarse(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<{ reabiertos: number; estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_deshacer_sin_operarse", {
    p_estancia: estanciaId,
  })) as unknown as { reabiertos: number; estado: EstadoEstancia };
  return { reabiertos: Number(r.reabiertos), estado: r.estado };
}

export async function marcarAltaDemorada(
  cliente: ClienteSupabase,
  estanciaId: string,
  causa: string,
  opciones: Omit<OpcionesDeEstado, "motivo"> = {},
): Promise<Estancia> {
  return cambiarEstado(cliente, estanciaId, "alta_demorada", { ...opciones, motivo: causa });
}

/**
 * `version`: la del paciente que vio quien toca; si otra persona lo cambió, no se pisa (1297). `visto`: si estaba grave y por
 * qué; compara solo eso, y manda sobre la versión (1419).
 */
export async function marcarGrave(
  cliente: ClienteSupabase,
  estanciaId: string,
  grave: boolean,
  motivo?: string,
  version?: number,
  visto?: { grave: GraveVisto },
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_marcar_grave",
    sinVacios({
      p_estancia: estanciaId,
      p_grave: grave,
      p_motivo: motivo,
      p_version: version,
      p_visto: visto as unknown as Json | undefined,
    }),
  );
}

/**
 * @deprecated Ronda 2: los impedimentos ya no existen (eran ejemplos de motivo de gravedad);
 * usa `marcarGrave(cliente, id, true, "Traumatismo craneoencefálico")`. La base responde que ya
 * no se usa.
 */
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
    /** El pendiente VPO/VPA que esta captura cierra: candado contra el doble trabajo (0591). */
    pendiente?: string;
    visto?: unknown;
  },
): Promise<Valoracion> {
  return llamar(
    cliente,
    "fn_capturar_valoracion",
    sinVacios({
      p_pendiente: v.pendiente,
      p_estancia: estanciaId,
      p_tipo: v.tipo,
      p_resultado: v.resultado,
      p_fecha: v.fecha,
      p_riesgo: v.riesgo,
      p_nota: v.nota,
      p_clave_idempotencia: v.clave,
      p_visto: loVisto(v.visto),
    }),
  );
}

/** «Deshacer» del aviso: 10 min, quien la capturó o el jefe (0450). */
export async function deshacerValoracion(
  cliente: ClienteSupabase,
  valoracionId: string,
): Promise<Valoracion> {
  return llamar(cliente, "fn_deshacer_valoracion", { p_valoracion: valoracionId });
}

/** «Editar recomendaciones»: la versión anterior queda anulada, no se pisa (0450). */
export async function corregirRecomendaciones(
  cliente: ClienteSupabase,
  valoracionId: string,
  texto: string,
  clave?: string,
): Promise<Valoracion> {
  return llamar(
    cliente,
    "fn_corregir_recomendaciones",
    sinVacios({ p_valoracion: valoracionId, p_texto: texto, p_clave_idempotencia: clave }),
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

// ── La valoración que no se suelta (0463) ──────────────────────────────────────
/** Lo que pidió el valorador, como lo recibe la base (app.hilo_crear_pedidos). */
export interface PedidoDelHilo {
  que: string;
  texto?: string;
  estudio?: string;
  formato?: string;
  /** «existente» (0468): el pendiente que ya pidió la otra valoración. */
  pendiente?: string;
}

/** Lo que devuelven las respuestas del hilo. */
export interface RespuestaHilo {
  vueltaId: string;
  valoracionId: string | null;
  fase: string | null;
  dueno: string | null;
  hijos: { id: string; tipo: string; descripcion: string | null; nuevo: boolean }[];
}

function respuestaHilo(x: Json): RespuestaHilo {
  const r = (x ?? {}) as Record<string, unknown>;
  return {
    vueltaId: String(r.vuelta_id ?? ""),
    valoracionId: typeof r.valoracion_id === "string" ? r.valoracion_id : null,
    fase: typeof r.fase === "string" ? r.fase : null,
    dueno: typeof r.dueno === "string" ? r.dueno : null,
    hijos: Array.isArray(r.hijos) ? (r.hijos as RespuestaHilo["hijos"]) : [],
  };
}

const pedidosJson = (p: readonly PedidoDelHilo[]) =>
  p.map((x) => sinVacios({ ...x })) as unknown as Json;

/** «No apto» con su embudo: la madre sigue viva; nacen los hijos; o pasa a Cardiología. */
export async function valoracionNoApta(
  cliente: ClienteSupabase,
  pendienteId: string,
  d: {
    motivo: string;
    siguiente: string;
    pasaA?: string;
    pedidos: readonly PedidoDelHilo[];
    clave?: string;
    visto?: unknown;
  },
): Promise<RespuestaHilo> {
  return respuestaHilo(
    await llamar(
      cliente,
      "fn_valoracion_no_apta",
      sinVacios({
        p_pendiente: pendienteId,
        p_motivo: d.motivo,
        p_siguiente: d.siguiente,
        p_pasa_a: d.pasaA,
        p_pedidos: pedidosJson(d.pedidos),
        p_clave: d.clave,
        p_visto: loVisto(d.visto),
      }),
    ),
  );
}

/** «¿Qué contestó Neumología?» de una interconsulta del hilo. */
export async function contestarInterconsulta(
  cliente: ClienteSupabase,
  pendienteId: string,
  d: { respuesta: string; texto?: string; pedidos: readonly PedidoDelHilo[]; clave?: string },
): Promise<RespuestaHilo> {
  return respuestaHilo(
    await llamar(
      cliente,
      "fn_contestar_interconsulta",
      sinVacios({
        p_pendiente: pendienteId,
        p_respuesta: d.respuesta,
        p_texto: d.texto,
        p_pedidos: pedidosJson(d.pedidos),
        p_clave: d.clave,
      }),
    ),
  );
}

/** «Agregar algo que pidieron» y «Todavía no está en condiciones». */
export async function agregarPedido(
  cliente: ClienteSupabase,
  nodoId: string,
  pedidos: readonly PedidoDelHilo[],
  visto?: unknown,
): Promise<{ hijos: RespuestaHilo["hijos"]; fase: string | null }> {
  const r = (await llamar(
    cliente,
    "fn_agregar_pedido",
    sinVacios({
      p_nodo: nodoId,
      p_pedidos: pedidosJson(pedidos),
      p_visto: loVisto(visto),
    }),
  )) as Record<string, unknown> | null;
  return {
    hijos: Array.isArray(r?.hijos) ? (r.hijos as RespuestaHilo["hijos"]) : [],
    fase: typeof r?.fase === "string" ? r.fase : null,
  };
}

/** Deshace una respuesta (10 min, quien la capturó o el jefe): dice qué se canceló y qué queda. */
export async function deshacerVuelta(
  cliente: ClienteSupabase,
  vueltaId: string,
): Promise<{ cancelados: string[]; quedan: string[] }> {
  const r = (await llamar(cliente, "fn_deshacer_vuelta", { p_vuelta: vueltaId })) as Record<
    string,
    unknown
  > | null;
  const lista = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === "string") : []);
  return { cancelados: lista(r?.cancelados), quedan: lista(r?.quedan) };
}

// ── Cierre del flujo de valoraciones (0467–0469) ──────────────────────────────
/** Lo que devuelven las decisiones del hilo. */
export interface RespuestaDecision {
  decisionId: string;
  fase: string | null;
  estado: string | null;
  hijos: RespuestaHilo["hijos"];
}

function respuestaDecision(x: Json): RespuestaDecision {
  const r = (x ?? {}) as Record<string, unknown>;
  return {
    decisionId: String(r.decision_id ?? ""),
    fase: typeof r.fase === "string" ? r.fase : null,
    estado: typeof r.estado === "string" ? r.estado : null,
    hijos: Array.isArray(r.hijos) ? (r.hijos as RespuestaHilo["hijos"]) : [],
  };
}

/** «¿Qué se decide con este paciente?» (no es candidato): solo la jefatura (la base lo exige). */
export async function decidirNoCandidato(
  cliente: ClienteSupabase,
  pendienteId: string,
  d: {
    decision: string;
    nota?: string;
    pasaA?: string;
    clave?: string;
    /** La que se vio: si ya se decidió o la que sigue es otra, la base no guarda (1459). */
    decisionId?: string | null;
  },
): Promise<RespuestaDecision> {
  return respuestaDecision(
    await llamar(
      cliente,
      "fn_decidir_no_candidato",
      sinVacios({
        p_pendiente: pendienteId,
        p_decision: d.decision,
        p_nota: d.nota,
        p_pasa_a: d.pasaA,
        p_clave: d.clave,
        p_decision_vista: d.decisionId ?? undefined,
      }),
    ),
  );
}

/** «No se pudo: … ¿Qué hacemos?». */
export async function decidirNoSePudo(
  cliente: ClienteSupabase,
  pendienteId: string,
  decision: string,
  clave?: string,
  /** La que se vio: si ya se decidió o la que sigue es otra, la base no guarda (1459). */
  decisionId?: string | null,
): Promise<RespuestaDecision> {
  return respuestaDecision(
    await llamar(
      cliente,
      "fn_decidir_no_se_pudo",
      sinVacios({
        p_pendiente: pendienteId,
        p_decision: decision,
        p_clave: clave,
        p_decision_vista: decisionId ?? undefined,
      }),
    ),
  );
}

/** «Deshacer» de una decisión (10 min, quien decidió o el jefe). */
export async function deshacerDecision(
  cliente: ClienteSupabase,
  decisionId: string,
): Promise<void> {
  await llamar(cliente, "fn_deshacer_decision", { p_decision: decisionId });
}

/** «Pedir revaloración» a un toque (aviso de los 30 días o «cambió algo»). */
export async function pedirRevaloracion(
  cliente: ClienteSupabase,
  estanciaId: string,
  tipo: "vpo" | "vpa",
  motivo?: string,
  clave?: string,
): Promise<{ pendienteId: string }> {
  const r = (await llamar(
    cliente,
    "fn_pedir_revaloracion",
    sinVacios({ p_estancia: estanciaId, p_tipo: tipo, p_motivo: motivo, p_clave: clave }),
  )) as Record<string, unknown> | null;
  return { pendienteId: String(r?.pendiente_id ?? "") };
}

export async function deshacerPedirRevaloracion(
  cliente: ClienteSupabase,
  pendienteId: string,
): Promise<void> {
  await llamar(cliente, "fn_deshacer_pedir_revaloracion", { p_pendiente: pendienteId });
}

/** «Ya está en condiciones de revalorar» (Actualizar hoy). */
export async function yaEnCondiciones(
  cliente: ClienteSupabase,
  estanciaId: string,
  nota?: string,
  clave?: string,
  motivo?: MotivoCorregido | null,
  visto?: unknown,
): Promise<{ actualizacionId: string; cerrados: number }> {
  const r = (await llamar(
    cliente,
    "fn_ya_en_condiciones",
    sinVacios({
      p_estancia: estanciaId,
      p_nota: nota,
      p_clave: clave,
      p_motivo: motivo?.texto,
      p_motivo_visto: motivo?.visto ?? undefined,
      p_visto: loVisto(visto),
    }),
  )) as Record<string, unknown> | null;
  return {
    actualizacionId: String(r?.actualizacion_id ?? ""),
    cerrados: typeof r?.cerrados === "number" ? r.cerrados : 0,
  };
}

export async function deshacerEnCondiciones(
  cliente: ClienteSupabase,
  actualizacionId: string,
): Promise<void> {
  await llamar(cliente, "fn_deshacer_en_condiciones", { p_actualizacion: actualizacionId });
}

/** «Todavía no está en condiciones»: ¿qué falta? (vuelve a «en espera»). */
export async function todaviaNoEnCondiciones(
  cliente: ClienteSupabase,
  pendienteId: string,
  pedidos: readonly PedidoDelHilo[],
): Promise<{ hijos: RespuestaHilo["hijos"]; fase: string | null }> {
  const r = (await llamar(cliente, "fn_todavia_no_en_condiciones", {
    p_pendiente: pendienteId,
    p_pedidos: pedidosJson(pedidos),
  })) as Record<string, unknown> | null;
  return {
    hijos: Array.isArray(r?.hijos) ? (r.hijos as RespuestaHilo["hijos"]) : [],
    fase: typeof r?.fase === "string" ? r.fase : null,
  };
}

// ── Pendientes ─────────────────────────────────────────────────────────────────
/**
 * Crea un pendiente. Lo escrito en «Agregar pendiente» (`datos.escrito`) admite varios abiertos del
 * mismo tipo (0605); `clave`, la del envío (se genera al abrir el diálogo), hace que un doble toque o
 * un reintento devuelvan el mismo. Lo de las reglas y los rápidos de antes sigue siendo uno por tipo
 * (si ya hay uno abierto igual, devuelve ese).
 */
export async function crearPendiente(
  cliente: ClienteSupabase,
  estanciaId: string,
  tipo: TipoPendiente,
  opciones: { descripcion?: string; datos?: Record<string, Json>; clave?: string } = {},
): Promise<Pendiente> {
  return llamar(
    cliente,
    "fn_crear_pendiente",
    sinVacios({
      p_estancia: estanciaId,
      p_tipo: tipo,
      p_descripcion: opciones.descripcion,
      p_datos: opciones.datos,
      p_clave: opciones.clave,
    }),
  );
}

export interface AntecedenteGuardado {
  /** Cómo queda dicho («Alergia: Penicilina»); null si ya se había recibido este mismo envío. */
  nota: string | null;
  /** Lo que quedó, con lo que otra persona haya anotado antes. null: sin preguntar. */
  quedo: string[] | null;
  /** Su pregunta quedó abierta (se quitó lo último, o alguien la abrió). */
  abierta: boolean;
  /** false: ya estaba igual y no se cambió nada; no hay nada propio que deshacer. */
  cambio: boolean;
  /** Cuándo la base leyó `quedo`: una lectura del censo anterior ya no dice lo de ahora. */
  leidoEn: string;
}

/**
 * Contestar una pregunta del ingreso (alergias, crónicas o anticoagulante) y cerrar su pendiente (0310). `respuesta`
 * vacía con `ninguna` = «Sin alergias conocidas», «Ninguna» o «No toma»; vacía sin ella = se quitó lo último y vuelve a
 * preguntarse. Agregar suma a lo que haya; quitar pide `confirmado`, la lista que se enseñó (1345). Si otra persona cambió algo, lanza un ErrorCenso con su `choque`.
 */
export async function contestarAntecedente(
  cliente: ClienteSupabase,
  estanciaId: string,
  pregunta: PreguntaAntecedente,
  respuesta: string[],
  con: {
    visto: Visto<AntecedenteVisto>;
    ninguna: boolean;
    clave?: string;
    confirmado?: string[];
  },
): Promise<AntecedenteGuardado> {
  const r = (await llamar(cliente, "fn_contestar_antecedente", {
    p_estancia: estanciaId,
    p_pregunta: pregunta,
    p_respuesta: respuesta,
    p_visto: con.visto,
    p_ninguna: con.ninguna,
    ...sinVacios({ p_clave: con.clave, p_confirmado: con.confirmado }),
  })) as {
    nota: string | null;
    respuesta: string[] | null;
    abierta: boolean;
    cambio: boolean;
    leido_en: string;
  };
  return {
    nota: r.nota,
    quedo: r.respuesta,
    abierta: r.abierta,
    cambio: r.cambio,
    leidoEn: r.leido_en,
  };
}

/**
 * «Deshacer» de lo que se acaba de anotar: `deshace` es la clave de ese guardado. La base regresa lo que ese guardado
 * reemplazó, en su lugar, y conserva lo que otra persona haya anotado en medio; si alguien lo tocó después, no escribe y
 * lanza con su `choque`.
 */
export async function deshacerAntecedente(
  cliente: ClienteSupabase,
  estanciaId: string,
  pregunta: PreguntaAntecedente,
  x: { deshace: string; clave: string },
): Promise<{ quedo: string[] | null; abierta: boolean; leidoEn: string }> {
  const r = (await llamar(cliente, "fn_deshacer_antecedente", {
    p_estancia: estanciaId,
    p_pregunta: pregunta,
    p_deshace: x.deshace,
    p_clave: x.clave,
  })) as { respuesta: string[] | null; abierta: boolean; leido_en: string };
  return { quedo: r.respuesta, abierta: r.abierta, leidoEn: r.leido_en };
}

/** Resolver con un toque; devuelve el encadenado ("¿ya se tomaron?") si se abrió o sigue abierto. */
export async function resolverPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  nota?: string,
): Promise<{ pendiente: Pendiente; siguiente: Pendiente | null; repetido?: boolean }> {
  return (await llamar(
    cliente,
    "fn_resolver_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_nota: nota }),
  )) as unknown as {
    pendiente: Pendiente;
    siguiente: Pendiente | null;
    repetido?: boolean;
  };
}

/** Lo deshecho sigue en otra fila (lo cerrado no se reabre): cuál es. */
const elQueSigueAbierto = (r: unknown): string | null =>
  (r as { pendiente?: { id?: string } | null } | null)?.pendiente?.id ?? null;

/**
 * "Deshacer" tras resolver con un toque (0070): abre uno nuevo igual, encadenado al que se cerró
 * (lo cerrado no se reabre), y cancela el "¿ya se tomaron?" que haya abierto ese cierre. Solo
 * quien lo cerró y dentro de 10 minutos. Repetirlo devuelve el mismo; si otra persona ya lo volvió a
 * cerrar, lo dice y no lo reabre (1386). `clave`: la del toque, para reintentar sin deshacer de más.
 */
export async function deshacerPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  clave?: string,
): Promise<string | null> {
  const r = await llamar(
    cliente,
    "fn_deshacer_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_clave: clave }),
  );
  return elQueSigueAbierto(r);
}

/**
 * «Deshacer» de un hecho de la lista (1386): lo que lo cerró, sea el toque, la captura o la valoración. La base elige.
 */
export async function deshacerHecho(
  cliente: ClienteSupabase,
  pendienteId: string,
  clave?: string,
): Promise<string | null> {
  const r = await llamar(
    cliente,
    "fn_deshacer_hecho",
    sinVacios({ p_pendiente: pendienteId, p_clave: clave }),
  );
  return elQueSigueAbierto(r);
}

/** «Deshacer» de asignar (1386): regresa a quien lo tenía, si nadie lo cambió después de `quedo`. */
export async function deshacerAsignacion(
  cliente: ClienteSupabase,
  pendienteId: string,
  quedo: string | null,
  clave?: string,
): Promise<void> {
  await llamar(
    cliente,
    "fn_deshacer_asignacion",
    sinVacios({ p_pendiente: pendienteId, p_quedo: quedo ?? undefined, p_clave: clave }),
  );
}

/** «Deshacer» de una foto recién guardada en un pendiente (1386): se anula, no se borra. */
export async function deshacerFoto(cliente: ClienteSupabase, archivoId: string): Promise<void> {
  await llamar(cliente, "fn_deshacer_foto", { p_archivo: archivoId });
}

/**
 * «Deshacer» de una captura de laboratorios (1386): anula sus números y su hoja, y lo que cerró vuelve a
 * quedar pendiente. Solo quien la capturó y dentro de 10 minutos.
 */
export async function deshacerBateria(cliente: ClienteSupabase, bateriaId: string): Promise<void> {
  await llamar(cliente, "fn_deshacer_bateria", { p_bateria: bateriaId });
}

/** Un primer tiempo cumplido: cuál impresión (o entrega) quedó y si la puso este toque. */
export interface PrimerTiempo {
  pendienteId: string;
  /** Lo que regresa «No se imprimió» y el «Deshacer» de «Ya la entregué»: esta, no la última (1527). */
  solicitudId: string;
  /** Cómo quedó en la base: puede no ser lo de este toque, si la misma persona ya la había pedido. */
  modo: "impresa" | "sin_imprimir";
  /** La puso este toque, aunque la respuesta haya llegado al segundo intento. */
  cambio: boolean;
}

function primerTiempo(crudo: unknown, clave: string | undefined): PrimerTiempo {
  const r = crudo as {
    pendiente_id: string;
    repetida: boolean;
    solicitud: {
      id: string;
      modo: PrimerTiempo["modo"];
      clave_idempotencia: string | null;
      deshecha_en: string | null;
    };
  };
  return {
    pendienteId: r.pendiente_id,
    solicitudId: r.solicitud.id,
    modo: r.solicitud.modo,
    cambio:
      !r.repetida ||
      (!!clave && r.solicitud.clave_idempotencia === clave && !r.solicitud.deshecha_en),
  };
}

/**
 * «Ya la entregué sin imprimir» (0401): cumple el primer tiempo de un pendiente de solicitud sin la
 * hoja de Argus; el mismo pendiente pasa a «recabar». `clave`: la del toque (idempotencia).
 */
export async function solicitarSinImprimir(
  cliente: ClienteSupabase,
  pendienteId: string,
  clave?: string,
): Promise<PrimerTiempo> {
  return primerTiempo(
    await llamar(
      cliente,
      "fn_pendiente_solicitar",
      sinVacios({ p_pendiente: pendienteId, p_clave: clave }),
    ),
    clave,
  );
}

/**
 * La hoja emitida de una solicitud SALIÓ (la hoja de compartir del teléfono terminó, o en
 * escritorio se abrió el diálogo de impresión): el primer tiempo del pendiente se cumple con esa hoja y su folio
 * (0540). El pendiente sale de la hoja, en la base; idempotente con la clave. Con otra clave, la misma
 * hoja se vuelve a marcar después de «No se imprimió» (1527).
 */
export async function marcarSolicitudImpresa(
  cliente: ClienteSupabase,
  formatoEmitidoId: string,
  clave?: string,
): Promise<PrimerTiempo> {
  return primerTiempo(
    await llamar(
      cliente,
      "fn_marcar_solicitud_impresa",
      sinVacios({ p_formato_emitido: formatoEmitidoId, p_clave: clave }),
    ),
    clave,
  );
}

/**
 * «No se imprimió» (1527): regresa ESA impresión (o esa entrega sin imprimir) y el pendiente vuelve a
 * «Falta pedir» con su hoja y su folio. Quién y hasta cuándo lo decide la base; si algo cambió después,
 * lo dice con quién y qué, y no toca nada.
 */
export async function noSeImprimio(
  cliente: ClienteSupabase,
  solicitudId: string,
  clave: string,
): Promise<void> {
  await llamar(cliente, "fn_no_se_imprimio", { p_solicitud: solicitudId, p_clave: clave });
}

/** Lo que pasó con cada una de varias: una que la base rechaza no detiene a las demás. */
export interface DeVarias<T> {
  hechas: T[];
  fallas: { id: string; error: string }[];
}

/** Una de varias, con su clave: repetirla no la hace dos veces. */
export interface PedidoDeVarias {
  id: string;
  clave: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
const MAX_VARIAS = 400;

/** Lo que se pide de varias, limpio. Si una no se entiende, no se hace ninguna. */
function variasValidas(l: unknown): PedidoDeVarias[] {
  if (
    !Array.isArray(l) ||
    !l.length ||
    l.length > MAX_VARIAS ||
    !l.every((x) => esUuid(x?.id) && esUuid(x.clave))
  )
    throw new ErrorCenso("dato_invalido", "No se entendió cuáles.");
  return l.map((x) => ({ id: x.id, clave: x.clave }));
}

/** Una por una. Sin respuesta de la base se cae: no se sabe en qué quedó y se repite con sus claves. */
async function cadaUna<T>(
  pedidos: readonly PedidoDeVarias[],
  hacer: (p: PedidoDeVarias) => Promise<T>,
): Promise<DeVarias<T>> {
  const r: DeVarias<T> = { hechas: [], fallas: [] };
  for (const p of variasValidas(pedidos)) {
    try {
      r.hechas.push(await hacer(p));
    } catch (e) {
      if (!(e instanceof ErrorCenso) || sinRespuestaDeLaBase(e)) throw e;
      r.fallas.push({ id: p.id, error: e.message });
    }
  }
  return r;
}

/** Las hojas que salieron juntas: `id` es el de la hoja (`marcarSolicitudImpresa`). */
export const marcarSolicitudesImpresas = (
  cliente: ClienteSupabase,
  hojas: readonly PedidoDeVarias[],
) =>
  cadaUna(hojas, async (h) => ({
    hojaId: h.id,
    ...(await marcarSolicitudImpresa(cliente, h.id, h.clave)),
  }));

/** «Ya las entregué sin imprimir»: `id` es el del pendiente. */
export const solicitarVariasSinImprimir = (
  cliente: ClienteSupabase,
  pendientes: readonly PedidoDeVarias[],
) => cadaUna(pendientes, (p) => solicitarSinImprimir(cliente, p.id, p.clave));

/** Las que no salieron: `id` es el de la solicitud (`noSeImprimio`). Regresa los ids que sí volvieron. */
export const noSeImprimieron = (cliente: ClienteSupabase, solicitudes: readonly PedidoDeVarias[]) =>
  cadaUna(solicitudes, async (s) => {
    await noSeImprimio(cliente, s.id, s.clave);
    return s.id;
  });

/**
 * Asignar un pendiente abierto a un residente activo del servicio, o dejarlo «a quien lo tome»
 * con `para` nulo (0401). Solo el jefe (dirige; si es prioritario, con su operación) o un médico
 * de base. La base vuelve a comprobarlo todo. `cambio`: false si ya lo tenía esa persona.
 */
export async function asignarPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  para: string | null,
  clave?: string,
): Promise<{ asignadaA: string | null; cambio: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_asignar_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_para: para ?? undefined, p_clave: clave }),
  )) as { asignada_a: string | null; cambio?: boolean };
  return { asignadaA: r.asignada_a ?? null, cambio: r.cambio !== false };
}

/**
 * Quitar un pendiente agregado por error = ANULAR (0141), no borrar: motivo obligatorio (lista
 * de un toque o "otro" con texto), quién y cuándo, en la auditoría. Quien lo agregó, en sus
 * primeros 10 minutos; después, solo el jefe. Los que nacen solos no los anula el personal.
 * Lo decide la base; repetirlo devuelve el mismo.
 */
export async function anularPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  motivo: MotivoAnulacion,
  detalle?: string,
): Promise<{ pendiente: Pendiente; repetido: boolean }> {
  return (await llamar(
    cliente,
    "fn_anular_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_motivo: motivo, p_detalle: detalle }),
  )) as unknown as { pendiente: Pendiente; repetido: boolean };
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

// ── Traslado a otra unidad (envio_tercer_nivel), otro servicio, actualización diaria ──────────────────────────
export async function registrarEnvioTercerNivel(
  cliente: ClienteSupabase,
  estanciaId: string,
  envio: { fecha?: string; folio?: string; destino?: string } | null,
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_envio_tercer_nivel",
    sinVacios({
      p_estancia: estanciaId,
      p_enviar: envio !== null,
      p_fecha: envio?.fecha,
      p_folio: envio?.folio,
      p_destino: envio?.destino,
    }),
  );
}

/**
 * «A cargo de otro servicio» (0042) con la misma firma: desde 0556 inicia el MANEJO CONJUNTO (una
 * marca, no un pendiente). Motivo obligatorio.
 */
export async function marcarACargoDeOtroServicio(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo: string,
  servicio?: string,
): Promise<{ manejoConjunto: { id: string }; estado: EstadoEstancia; version: number }> {
  const r = (await llamar(
    cliente,
    "fn_a_cargo_otro_servicio",
    sinVacios({ p_estancia: estanciaId, p_motivo: motivo, p_servicio: servicio }),
  )) as unknown as { manejo_conjunto: { id: string }; estado: EstadoEstancia; version: number };
  return { manejoConjunto: r.manejo_conjunto, estado: r.estado, version: r.version };
}

/**
 * Manejo conjunto con otro servicio (0556): la marca. `origen` «ingreso» cuando entra como
 * interconsulta (no cambia su estado); «pasa» desde el censo (en evolución con el motivo).
 */
export async function iniciarManejoConjunto(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { servicio: string; motivo?: string; origen?: "pasa" | "ingreso"; clave?: string },
): Promise<{ id: string; estado: EstadoEstancia }> {
  const r = (await llamar(
    cliente,
    "fn_manejo_conjunto",
    sinVacios({
      p_estancia: estanciaId,
      p_servicio: d.servicio,
      p_motivo: d.motivo,
      p_origen: d.origen,
      p_clave: d.clave,
    }),
  )) as unknown as { id: string; estado: EstadoEstancia };
  return { id: r.id, estado: r.estado };
}

/** «Ya no hay manejo conjunto»: se quita la marca y sigue en Ortopedia (0556). */
export async function concluirManejoConjunto(
  cliente: ClienteSupabase,
  estanciaId: string,
  clave?: string,
): Promise<{ id: string; servicio: string; repetido: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_concluir_manejo_conjunto",
    sinVacios({ p_estancia: estanciaId, p_clave: clave }),
  )) as unknown as { id: string; servicio: string; repetido: boolean };
  return { id: r.id, servicio: r.servicio, repetido: r.repetido === true };
}

/** Deshacer «Ya no hay manejo conjunto» (10 minutos, quien lo hizo o el jefe). */
export async function reabrirManejoConjunto(
  cliente: ClienteSupabase,
  manejoId: string,
): Promise<void> {
  await llamar(cliente, "fn_reabrir_manejo_conjunto", { p_manejo: manejoId });
}

/**
 * Actualización diaria de un toque (sigue igual / mejoró / empeoró / ya puede irse → listo para
 * alta; a cargo de otro servicio también "regresa a Ortopedia") con nota opcional y, si se corrigió,
 * el motivo (1431).
 */
export async function registrarActualizacionDiaria(
  cliente: ClienteSupabase,
  estanciaId: string,
  valor: ValorActualizacion,
  opciones: {
    nota?: string;
    clave?: string;
    origen?: OrigenActualizacion;
    motivo?: MotivoCorregido | null;
    visto?: VistoParaLaBase;
  } = {},
): Promise<{ actualizacion: ActualizacionDiaria; estado: EstadoEstancia; repetida: boolean }> {
  return (await llamar(
    cliente,
    "fn_actualizacion_diaria",
    sinVacios({
      p_estancia: estanciaId,
      p_valor: valor,
      p_nota: opciones.nota,
      p_clave_idempotencia: opciones.clave,
      p_origen: opciones.origen,
      p_motivo: opciones.motivo?.texto,
      p_motivo_visto: opciones.motivo?.visto ?? undefined,
      p_visto: opciones.visto as unknown as Json | undefined,
    }),
  )) as unknown as {
    actualizacion: ActualizacionDiaria;
    estado: EstadoEstancia;
    repetida: boolean;
  };
}

/**
 * De dónde vino la actualización diaria (0340): el embudo «Actualizar hoy» o «Sigue igual» de un
 * toque desde la lista «Sin actualizar hoy». Sirve para medir el uso sin captura extra.
 */
export type OrigenActualizacion = "embudo" | "un_toque";

/**
 * «Deshacer» de una actualización diaria (0340): no se borra, queda anulada con quién y cuándo.
 * Solo quien la registró (o el jefe), la de hoy y dentro de 10 minutos.
 */
export async function anularActualizacion(
  cliente: ClienteSupabase,
  actualizacionId: string,
): Promise<{ actualizacion: ActualizacionDiaria; repetida: boolean }> {
  return (await llamar(cliente, "fn_anular_actualizacion", {
    p_actualizacion: actualizacionId,
  })) as unknown as { actualizacion: ActualizacionDiaria; repetida: boolean };
}

// ── Salida del operado ─────────────────────────────────────────────────────────
/**
 * `visto`: lo que enseñaba el embudo, tal como llega (el estado y, con `grave`, si estaba grave); si otra persona lo cambió, no
 * se guarda nada. `grave`: por qué lo está; queda junto con la salida o no queda. `clave`: la misma al reintentar (1473).
 */
export async function marcarSalidaOperado(
  cliente: ClienteSupabase,
  estanciaId: string,
  salida: SalidaOperado,
  opciones: {
    motivo?: string;
    cirugiaId?: string;
    grave?: string;
    visto?: unknown;
    clave?: string;
  } = {},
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
      p_visto: vistoDeLaSalida(opciones.visto),
      p_grave: opciones.grave,
      p_clave: opciones.clave,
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
/**
 * cama null o "" = en espera. Ocupada: lanza cama_ocupada, salvo `intercambiar`. `deOtroServicio`: si la pantalla lo veía
 * en una cama de otro servicio; si ya no es así, la base no la cambia y dice dónde está (1376). `visto`: la cama que se
 * veía al abrir (1419). `cambio`: false si ya estaba así.
 */
export async function cambiarCama(
  cliente: ClienteSupabase,
  estanciaId: string,
  cama: string | null,
  opciones: {
    intercambiar?: boolean;
    version?: number;
    deOtroServicio?: boolean;
    visto?: { cama: CamaVista };
    clave?: string;
  } = {},
): Promise<{
  cama: string | null;
  cambio: boolean;
  intercambiadaCon: string | null;
  camaDeLaOtra: string | null;
}> {
  const r = (await llamar(
    cliente,
    "fn_cambiar_cama",
    sinVacios({
      p_estancia: estanciaId,
      p_cama: cama ?? "",
      p_intercambiar: opciones.intercambiar,
      p_version: opciones.version,
      p_de_otro_servicio: opciones.deOtroServicio,
      p_visto: opciones.visto as unknown as Json | undefined,
      p_clave: opciones.clave,
    }),
  )) as unknown as {
    cama: string | null;
    cambio?: boolean;
    intercambiada_con: string | null;
    cama_de_la_otra: string | null;
  };
  return {
    cama: r.cama,
    cambio: r.cambio !== false,
    intercambiadaCon: r.intercambiada_con,
    camaDeLaOtra: r.cama_de_la_otra,
  };
}

/** «Liberar y usar» (1419): la cama apartada de `de` pasa a este paciente. Cambian los dos o ninguno. */
export async function usarCamaApartada(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { de: string; cama: string; visto: { cama: CamaVista }; clave: string },
): Promise<{ cama: string }> {
  const r = (await llamar(cliente, "fn_usar_cama_apartada", {
    p_estancia: estanciaId,
    p_de: d.de,
    p_cama: d.cama,
    p_visto: d.visto as unknown as Json,
    p_clave: d.clave,
  })) as unknown as { cama: string };
  return { cama: r.cama };
}

/**
 * Deshace el guardado de esa clave (cama, «Liberar y usar»; 1419): regresa lo que reemplazó. Si algo de eso cambió
 * después, la base no toca nada y contesta qué hay, quién y cuándo.
 */
export async function deshacerEnCenso(
  cliente: ClienteSupabase,
  estanciaId: string,
  deshace: string,
  clave: string,
): Promise<{ cama: string | null }> {
  const r = (await llamar(cliente, "fn_deshacer_en_censo", {
    p_estancia: estanciaId,
    p_deshace: deshace,
    p_clave: clave,
  })) as unknown as { cama: string | null };
  return { cama: r.cama };
}

// ── Egreso ─────────────────────────────────────────────────────────────────────
/** Alta, defunción, traslado o alta voluntaria. Repetir la misma persona lo mismo no hace nada (1376). */
export interface DatosEgreso {
  tipo: TipoEgreso;
  /** Obligatorio salvo defunción (no aplica). Sugerido: `ambulanciaSugerida(cie10)`. */
  medio?: MedioEgreso;
  /** Con ambulancia: si ya está, se pidió o no se ha pedido (estas dos no egresan: alta demorada). */
  ambulancia?: "disponible" | "solicitada" | "no_solicitada";
  /** Qué pasa con los pendientes abiertos (un toque); sin respuesta quedan abiertos. */
  pendientes?: "resueltos" | "no_aplican" | "uno_por_uno";
  /** Con "uno_por_uno". */
  decisiones?: { pendienteId: string; decision: DecisionPendiente }[];
  /**
   * Traslado: unidad de destino (de la lista del jefe o escrita). Opcional. Pasa a otro servicio
   * (`cambio_servicio`): el servicio que lo recibe, obligatorio.
   */
  destino?: string;
  /** Pasa a otro servicio: su cama allá (hasta 8 caracteres), si se sabe. */
  cama?: string | null;
  /**
   * Hora real del egreso (ISO) cuando se registra después; sin ella, la del servidor. La base la
   * rechaza si es futura o anterior al ingreso y sella aparte la hora de captura (0215).
   */
  egresoEn?: string;
  /** Se va sin operarse (0421): cierra el protocolo con ese motivo en el mismo guardado (1376). */
  sinCirugia?: MotivoSinCirugia;
  /** Su cirugía programada (1475): por qué se va y lo que se veía de ella. La base no guarda si cambió. */
  cirugia?: CirugiaDelPlan;
  /** La misma al repetir el envío: si otra persona ya lo regresó, no lo vuelve a sacar (1376). */
  clave?: string;
  visto?: VistoParaLaBase;
}

/**
 * Egreso (alta, defunción, traslado, alta voluntaria) con medio y decisión sobre los pendientes;
 * nunca bloquea. Con ambulancia que aún no está: NO egresa, queda "alta demorada · Sin
 * ambulancia" (y el pendiente "Solicitar ambulancia" si no se ha pedido). Repetir lo mismo no hace
 * nada; si ya lo egresó otra persona, o ya se guardó y alguien lo
 * regresó, lanza y dice quién, cuándo y qué quedó (1376).
 */
export async function egresar(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: DatosEgreso,
): Promise<{
  egresado: boolean;
  repetido: boolean;
  estado: EstadoEstancia;
  pendientesCerrados: number;
  egresoEn: string | null;
  /** Cuál egreso es (su captura, tal como la contesta la base): va en «Deshacer». */
  egreso: string | null;
  registradoDespues: boolean;
  /** Las cirugías que quitó; null si era repetido: esta vez no quitó nada. */
  quitadas: CirugiaQuitada[] | null;
}> {
  // Pasa a otro servicio (0556): su propia función (servicio que lo recibe y su cama, sin medio).
  const r = (d.tipo === "cambio_servicio"
    ? await llamar(
        cliente,
        "fn_egresar_cambio_servicio",
        sinVacios({
          p_estancia: estanciaId,
          p_servicio: d.destino ?? "",
          p_cama: d.cama ?? undefined,
          p_pendientes: d.pendientes,
          p_decisiones: d.decisiones?.map((x) => ({
            pendiente_id: x.pendienteId,
            decision: x.decision,
          })),
          p_egreso_en: d.egresoEn,
          p_clave: d.clave,
          p_cirugia: d.cirugia && cirugiaParaLaBase(d.cirugia),
          p_visto: d.visto as unknown as Json | undefined,
        }),
      )
    : await llamar(
        cliente,
        "fn_egresar_censo",
        sinVacios({
          p_estancia: estanciaId,
          p_tipo: d.tipo,
          p_medio: d.medio,
          p_ambulancia: d.ambulancia,
          p_pendientes: d.pendientes,
          p_decisiones: d.decisiones?.map((x) => ({
            pendiente_id: x.pendienteId,
            decision: x.decision,
          })),
          p_destino: d.destino,
          p_egreso_en: d.egresoEn,
          p_sin_cirugia: d.sinCirugia,
          p_clave: d.clave,
          p_cirugia: d.cirugia && cirugiaParaLaBase(d.cirugia),
          p_visto: d.visto as unknown as Json | undefined,
        }),
      )) as unknown as {
    egresado: boolean;
    repetido: boolean;
    quirofano?: unknown;
    estado: EstadoEstancia;
    pendientes_cerrados: number;
    egreso_en?: string | null;
    egreso_capturado_en?: string | null;
    registrado_despues?: boolean | null;
  };
  return {
    egresado: r.egresado,
    repetido: r.repetido,
    estado: r.estado,
    pendientesCerrados: r.pendientes_cerrados,
    egresoEn: r.egreso_en ?? null,
    egreso: r.egreso_capturado_en ?? null,
    registradoDespues: r.registrado_despues === true,
    quitadas: quitadasDe(r.quirofano),
  };
}

/** Cerrar un pendiente con decisión: hecho (encadena), ya no aplica, o se resuelve en consulta externa. */
export async function decidirPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  decision: DecisionPendiente,
  nota?: string,
  visto?: unknown,
): Promise<{ pendiente: Pendiente; siguiente: Pendiente | null; repetido?: boolean }> {
  return (await llamar(
    cliente,
    "fn_decidir_pendiente",
    sinVacios({
      p_pendiente: pendienteId,
      p_decision: decision,
      p_nota: nota,
      p_visto: loVisto(visto),
    }),
  )) as unknown as { pendiente: Pendiente; siguiente: Pendiente | null; repetido?: boolean };
}

/**
 * Agrega el resultado a un laboratorio especial ya cerrado (g1, 0671): el texto del reporte, con
 * quién y cuándo, sin reescribir el cierre. La clave evita el doble toque.
 */
export async function agregarResultadoPendiente(
  cliente: ClienteSupabase,
  pendienteId: string,
  texto: string,
  clave?: string,
): Promise<{ repetido: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_agregar_resultado_pendiente",
    sinVacios({ p_pendiente: pendienteId, p_texto: texto, p_clave_idempotencia: clave }),
  )) as { repetido?: boolean } | null;
  return { repetido: r?.repetido === true };
}

// ── Preparación prequirúrgica del día previo ───────────────────────────────────
export type Preparacion = Fila<"cirugia_preparacion">;

/** Solo el jefe: fecha de la cirugía programada (mientras no exista la programación del equipo B). */
export async function prepararCirugia(
  cliente: ClienteSupabase,
  cirugiaId: string,
  fecha: string,
): Promise<Preparacion> {
  return llamar(cliente, "fn_preparar_cirugia", { p_cirugia: cirugiaId, p_fecha: fecha });
}

/** Marcar o desmarcar ayuno, indicaciones, suspender anticoagulante (si lo toma) o antibiótico. */
export async function marcarPreparacion(
  cliente: ClienteSupabase,
  cirugiaId: string,
  tarea: TareaPreparacion,
  hecho = true,
): Promise<Preparacion> {
  return llamar(cliente, "fn_marcar_preparacion", {
    p_cirugia: cirugiaId,
    p_tarea: tarea,
    p_hecho: hecho,
  });
}

/**
 * Deshace ese egreso (`egreso`: cuándo se registró; 1376), cualquiera hasta el siguiente corte de las 07:00; después solo
 * el jefe y con motivo. El que registró otra persona, solo con `deOtraPersona` (se enseñó quién y cuándo, y se confirmó).
 * Si ya se deshizo o hay otro, no cambia nada y lo dice. En el mismo guardado regresa su cirugía, si su lugar sigue libre (1475).
 */
export async function deshacerEgreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { egreso: string; motivo?: string; deOtraPersona?: boolean },
): Promise<{ cama: string | null; cirugias: CirugiaDeRegreso[] }> {
  const r = (await llamar(
    cliente,
    "fn_regresar_al_censo",
    sinVacios({
      p_estancia: estanciaId,
      p_motivo: d.motivo,
      p_egreso: d.egreso,
      p_de_otra_persona: d.deOtraPersona === true,
    }),
  )) as unknown as { cama: string | null; quirofano?: unknown };
  return { cama: r.cama, cirugias: regresadasDe(r.quirofano) };
}

// ── Ronda 2: pendientes libres, novedad, anular, retiro por error, tratante ────
/** Pendiente de texto libre ("Solicitar interconsulta a Hematología"). Si lo crea el jefe, va marcado como del jefe. */
export async function crearPendienteLibre(
  cliente: ClienteSupabase,
  estanciaId: string,
  texto: string,
  clave?: string,
): Promise<Pendiente> {
  return crearPendiente(cliente, estanciaId, "otro", { descripcion: texto, clave });
}

/**
 * El médico de base pide un pendiente a su nombre (0352): queda con la leyenda «Solicitado por» y,
 * si se elige, asignado a un residente activo del servicio. No es prioritario: entra como uno más.
 * Quién lo pide sale de la sesión; `clave` hace idempotente el toque (reintento = lo mismo).
 */
export async function pedirPendiente(
  cliente: ClienteSupabase,
  estanciaId: string,
  pedido: { tipo: TipoPendiente; descripcion?: string; datos?: Record<string, Json> },
  opciones: { para?: string | null; clave?: string } = {},
): Promise<{ pendienteId: string; asignadaA: string | null; solicitado: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_pedir_pendiente",
    sinVacios({
      p_estancia: estanciaId,
      p_tipo: pedido.tipo,
      p_descripcion: pedido.descripcion,
      p_para: opciones.para ?? undefined,
      p_clave: opciones.clave,
      p_datos: pedido.datos,
    }),
  )) as { pendiente_id?: string; asignada_a?: string | null; solicitado?: boolean } | null;
  return {
    pendienteId: String(r?.pendiente_id ?? ""),
    asignadaA: r?.asignada_a ?? null,
    solicitado: r?.solicitado === true,
  };
}

/** Al abrir la ficha: los pendientes nuevos que creó otra persona quedan vistos. Devuelve cuántos. */
export async function marcarPendientesVistos(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<number> {
  return llamar(cliente, "fn_marcar_pendientes_vistos", { p_estancia: estanciaId });
}

// ── Prioritarios del jefe (0380) ───────────────────────────────────────────────
// La base exige el papel de cada quien: el jefe (o su suplente vigente) marca, dirige, reintenta
// y quita; el residente dice «Voy yo», «No se pudo» y «Enterado». «Hecho» es la operación de
// siempre (resolverPendiente o su embudo): la prioridad deja de estar activa sola.

export interface MarcaHecha {
  prioridadId: string;
  pendienteId: string;
  /** Prioritarios activos del servicio después de marcar (la pantalla se los recuerda). */
  activos: number;
}

function marcaHecha(r: unknown): MarcaHecha {
  const o = (r ?? {}) as { prioridad_id?: string; pendiente_id?: string; activos?: number };
  return {
    prioridadId: String(o.prioridad_id ?? ""),
    pendienteId: String(o.pendiente_id ?? ""),
    activos: Number(o.activos ?? 0),
  };
}

/** «Marcar como prioritario» un pendiente abierto, opcionalmente dirigido a un residente. */
export async function marcarPrioritario(
  cliente: ClienteSupabase,
  pendienteId: string,
  opciones: { nota?: string | null; para?: string | null; clave?: string } = {},
): Promise<MarcaHecha> {
  return marcaHecha(
    await llamar(
      cliente,
      "fn_prioridad_marcar",
      sinVacios({
        p_pendiente: pendienteId,
        p_nota: opciones.nota ?? undefined,
        p_para: opciones.para ?? undefined,
        p_clave: opciones.clave,
      }),
    ),
  );
}

/** «Agregar pendiente prioritario»: crea el pendiente (queda «del jefe») y lo marca. */
export async function crearPendientePrioritario(
  cliente: ClienteSupabase,
  estanciaId: string,
  pedido: { tipo: TipoPendiente; descripcion?: string; datos?: Record<string, Json> },
  opciones: { nota?: string | null; para?: string | null; clave?: string } = {},
): Promise<MarcaHecha> {
  return marcaHecha(
    await llamar(
      cliente,
      "fn_pendiente_prioritario_crear",
      sinVacios({
        p_estancia: estanciaId,
        p_tipo: pedido.tipo,
        p_descripcion: pedido.descripcion,
        p_nota: opciones.nota ?? undefined,
        p_para: opciones.para ?? undefined,
        p_clave: opciones.clave,
        p_datos: pedido.datos,
      }),
    ),
  );
}

/** Dirigir a un residente, o dejarlo «a quien lo tome» (null). */
export async function dirigirPrioritario(
  cliente: ClienteSupabase,
  prioridadId: string,
  para: string | null,
): Promise<void> {
  await llamar(
    cliente,
    "fn_prioridad_dirigir",
    sinVacios({ p_prioridad: prioridadId, p_para: para ?? undefined }),
  );
}

export async function reintentarPrioritario(
  cliente: ClienteSupabase,
  prioridadId: string,
): Promise<void> {
  await llamar(cliente, "fn_prioridad_reintentar", { p_prioridad: prioridadId });
}

export async function quitarPrioridad(
  cliente: ClienteSupabase,
  prioridadId: string,
): Promise<void> {
  await llamar(cliente, "fn_prioridad_retirar", { p_prioridad: prioridadId });
}

/** «Voy yo»: nunca falla por carrera; si otra persona ganó, dice quién. */
export async function tomarPrioritario(
  cliente: ClienteSupabase,
  prioridadId: string,
): Promise<{ tomada: boolean; loTiene: string | null }> {
  const r = (await llamar(cliente, "fn_prioridad_tomar", { p_prioridad: prioridadId })) as {
    tomada?: boolean;
    lo_tiene?: { nombre?: string } | null;
  } | null;
  return { tomada: r?.tomada === true, loTiene: r?.lo_tiene?.nombre ?? null };
}

export async function noSePudoPrioritario(
  cliente: ClienteSupabase,
  prioridadId: string,
  motivo: string,
  nota: string | null,
): Promise<void> {
  await llamar(
    cliente,
    "fn_prioridad_no_se_pudo",
    sinVacios({ p_prioridad: prioridadId, p_motivo: motivo, p_nota: nota?.trim() || undefined }),
  );
}

/** «Enterado» de los avisos que se mostraron (claves de la lectura). */
export async function enteradoPrioritarios(
  cliente: ClienteSupabase,
  claves: { prioridad_id: string; ronda: number; desde: string }[],
): Promise<number> {
  return llamar(cliente, "fn_prioridad_enterado", { p_avisos: claves as unknown as Json });
}

/** Solo el jefe: devuelve al censo un ingreso anulado o retirado por error. */
export async function restituirEstancia(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo?: string,
): Promise<Estancia> {
  return llamar(
    cliente,
    "fn_restituir_estancia",
    sinVacios({ p_estancia: estanciaId, p_motivo: motivo }),
  );
}

/** Solo el jefe: cómo se asigna el tratante en su servicio. Devuelve el modo vigente. */
export async function configurarTratanteModo(
  cliente: ClienteSupabase,
  modo: "quien_ingresa" | "rol_al_ingresar" | "rol_al_asignar_cama",
): Promise<string> {
  return llamar(cliente, "fn_configurar_tratante_modo", { p_modo: modo });
}

/** Lista de unidades de destino de los traslados (la teclea el jefe). Devuelve la vigente. */
export async function configurarUnidadesDestino(
  cliente: ClienteSupabase,
  unidades: string[],
): Promise<string[]> {
  const r = await llamar(cliente, "fn_configurar_unidades_destino", { p_unidades: unidades });
  return Array.isArray(r) ? r.filter((x): x is string => typeof x === "string") : [];
}

/** Solo el jefe (0142): horas a partir de las cuales un pendiente es alerta. Devuelve el vigente. */
export async function configurarAlertaPendientes(
  cliente: ClienteSupabase,
  horas: number,
): Promise<number> {
  return llamar(cliente, "fn_configurar_alerta_pendientes", { p_horas: horas });
}

/** Días de vigencia de los laboratorios prequirúrgicos (0155; solo el jefe, de 1 a 180). */
export async function configurarVigenciaLabs(
  cliente: ClienteSupabase,
  dias: number,
): Promise<number> {
  return llamar(cliente, "fn_configurar_vigencia_labs", { p_dias: dias });
}

/**
 * Tras el ingreso: lo que falte del diagnóstico (código CIE-10 dejado para "Después", o el
 * complemento) queda como pendiente de regla. Idempotente.
 */
export async function pendientesDeDiagnostico(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<TipoPendiente[]> {
  const r = (await llamar(cliente, "fn_pendientes_diagnostico", {
    p_estancia: estanciaId,
  })) as { pendientes?: unknown } | null;
  return Array.isArray(r?.pendientes) ? (r.pendientes as TipoPendiente[]) : [];
}

/**
 * Corrige el diagnóstico desde la ficha: código CIE-10 (vacío = sigue sin código; uno ya
 * anotado se cambia, no se quita), complemento (obligatorio) y lado (obligatorio si el código lo
 * admite; si no se manda, la base lo lee del complemento o conserva el que tenía). Cierra los
 * pendientes de diagnóstico y queda en la auditoría de estancias.
 */
export async function corregirDiagnostico(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    cie10: string | null;
    complemento: string;
    lado?: "derecho" | "izquierdo" | "bilateral" | "no_aplica" | null;
    version?: number;
  },
): Promise<{ cambio: boolean; version: number }> {
  const r = (await llamar(
    cliente,
    "fn_corregir_diagnostico",
    sinVacios({
      p_estancia: estanciaId,
      p_diagnostico_cie10: d.cie10 ?? "",
      p_complemento: d.complemento,
      p_lado: d.lado ?? undefined,
      p_version: d.version,
    }),
  )) as { cambio?: boolean; version?: number } | null;
  return { cambio: !!r?.cambio, version: Number(r?.version ?? 0) };
}

/** Sí/No del médico: ¿fue cirugía mayor? (manda sobre la regla; dispara la Hb de control). */
export async function marcarCirugiaMayor(
  cliente: ClienteSupabase,
  cirugiaId: string,
  mayor: boolean,
): Promise<void> {
  await llamar(cliente, "fn_marcar_cirugia_mayor", { p_cirugia: cirugiaId, p_mayor: mayor });
}

/**
 * Ingreso «Posquirúrgico · cirugía de urgencia sin programar» (0967): registra su urgencia en
 * Quirófano (o liga la que Quirófano ya tenía de ese paciente). Idempotente por clave y por estancia.
 */
export async function urgenciaDelIngreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  datos: {
    diagnosticoCie10: string;
    diagnosticoTexto?: string;
    procedimientoCie9: string;
    procedimientoTexto?: string;
    motivo: string;
    motivoTexto?: string;
    cirujanoId: string;
  },
  clave: string,
): Promise<{ cirugiaId: string; ligada: boolean; folio: string | null }> {
  const r = (await llamar(cliente, "fn_urgencia_del_ingreso", {
    p_estancia: estanciaId,
    p_datos: sinVacios({
      diagnostico_cie10: datos.diagnosticoCie10,
      diagnostico_texto: datos.diagnosticoTexto,
      procedimiento_cie9: datos.procedimientoCie9,
      procedimiento_texto: datos.procedimientoTexto,
      motivo: datos.motivo,
      motivo_texto: datos.motivoTexto,
      cirujano_id: datos.cirujanoId,
    }),
    p_clave: clave,
  })) as unknown as { cirugia_id: string; ligada?: boolean; folio?: string | null };
  return { cirugiaId: r.cirugia_id, ligada: r.ligada === true, folio: r.folio ?? null };
}

/**
 * «¿Requiere material de osteosíntesis? Sí / No» (0968). Con Sí nace el pendiente
 * `material_osteosintesis` si no hay uno abierto; con No, nada. `visto`: lo que se veía al contestar; si otra persona ya dijo
 * otra cosa, no se guarda y se dice qué hay (1474).
 */
export async function contestarMaterial(
  cliente: ClienteSupabase,
  estanciaId: string,
  requiere: boolean,
  d: { visto: { material: boolean | null }; clave?: string },
): Promise<void> {
  await llamar(
    cliente,
    "fn_requiere_material",
    sinVacios({
      p_estancia: estanciaId,
      p_requiere: requiere,
      p_visto: d.visto as unknown as Json,
      p_clave: d.clave,
    }),
  );
}

/**
 * El «No» de quien acaba de contestarlo, también para su cirugía ligada, que decía que sí y no lo tiene pedido
 * (app.fn_material_no_requiere). Va después de `contestarMaterial`, así el «Sí» que se ve es el de ella; repetirlo no cambia nada.
 */
export async function suCirugiaNoRequiereMaterial(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<void> {
  await llamar(cliente, "fn_material_no_requiere", {
    p_estancia: estanciaId,
    p_visto: { requiere_material: true } as Json,
  });
}

/**
 * Lo ya contestado de «¿Requiere material?» en la estancia (0968): true = Sí, false = No, null =
 * sin contestar. Con la estancia leída por RLS (solo la del servicio de la sesión).
 */
export async function leerMaterialContestado(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<boolean | null> {
  const { data, error } = await cliente
    .from("estancias")
    .select("requiere_material")
    .eq("id", estanciaId)
    .maybeSingle();
  if (error) throw errorCenso(error);
  return data?.requiere_material ?? null;
}

/** Entrega de guardia cerrada: de qué guardia a cuál (lo decide la base con la rotación). */
export interface EntregaCerrada {
  id: string;
  entregadaEn: string;
  pacientes: number;
  guardiaEntrega: string | null;
  guardiaRecibe: string | null;
}

/**
 * Cierra la entrega de guardia (0185, 0187): de guardia a guardia. Qué guardia entrega y cuál
 * recibe lo decide la base con la rotación en ese instante; solo la cierra un residente de la
 * guardia que entrega. Se mandan cuántos pacientes, el conteo por sección y las guardias que
 * mostraba la pantalla: si el relevo ya es otro, la base no registra nada (hint relevo_cambio).
 * Idempotente por clave (doble toque).
 */
export async function entregarGuardia(
  cliente: ClienteSupabase,
  d: {
    clave: string;
    pacientes: number;
    secciones: Record<string, number>;
    /** Ids de la guardia que entrega y la que recibe según la pantalla. */
    relevo?: { entrega: string; recibe: string } | null;
  },
): Promise<EntregaCerrada> {
  const r = (await llamar(cliente, "fn_entregar_guardia", {
    p_clave_idempotencia: d.clave,
    p_pacientes: d.pacientes,
    p_secciones: d.secciones,
    ...(d.relevo ? { p_entrega: d.relevo.entrega, p_recibe: d.relevo.recibe } : {}),
  })) as {
    id: string;
    entregada_en: string;
    pacientes: number;
    guardia_entrega: { nombre: string } | null;
    guardia_recibe: { nombre: string } | null;
  };
  return {
    id: r.id,
    entregadaEn: r.entregada_en,
    pacientes: r.pacientes,
    guardiaEntrega: r.guardia_entrega?.nombre ?? null,
    guardiaRecibe: r.guardia_recibe?.nombre ?? null,
  };
}

/** El acuse «Recibido» como lo dice la base (0330). */
export interface AcuseRegistrado {
  por: string;
  en: string;
  automatico: boolean;
}

/**
 * «Recibido» de la guardia que entra (0330): un residente de la guardia que recibe confirma la
 * entrega ya cerrada del relevo de ahora. No cierra nada. Idempotente (el segundo toque, o el de
 * otro de la misma guardia, devuelve el primer acuse).
 */
export async function acusarEntrega(
  cliente: ClienteSupabase,
  entregaId: string,
): Promise<AcuseRegistrado> {
  const r = (await llamar(cliente, "fn_acusar_entrega", { p_entrega: entregaId })) as {
    recibida: { por: { nombre: string }; en: string; automatico: boolean } | null;
  };
  if (!r.recibida) throw new ErrorCenso("regla", "No quedó el acuse. Vuelve a intentarlo.");
  return { por: r.recibida.por.nombre, en: r.recibida.en, automatico: r.recibida.automatico };
}

/**
 * «Qué vigilar» de un paciente en la entrega (0330): sugerencias de un toque y texto libre. Lo
 * anota la guardia que cierra, dentro del horario y antes de cerrarla; vacío deja de decir algo.
 */
export async function guardarVigilar(
  cliente: ClienteSupabase,
  d: { estanciaId: string; etiquetas: string[]; texto: string | null },
): Promise<VigilarEntrega> {
  const r = (await llamar(cliente, "fn_guardar_vigilar", {
    p_estancia: d.estanciaId,
    p_etiquetas: d.etiquetas,
    // Sin texto: null (la base lo guarda vacío).
    p_texto: d.texto ?? "",
  })) as { etiquetas: string[]; texto: string | null; por: string | null; en: string | null };
  return { etiquetas: r.etiquetas ?? [], texto: r.texto, por: r.por, en: r.en };
}

export interface CargaPorMedico {
  modo: string;
  sin_tratante: number;
  temporales_sin_base: number;
  medicos: {
    id: string;
    nombre: string;
    orden_rol: number | null;
    ausente: boolean;
    pacientes: number;
    graves: number;
    en_evolucion: number;
    temporales: number;
  }[];
  /** De baja, o suplentes de fuera sin fechas hoy (1464): llevan pacientes, pero no se ofrecen. */
  ya_no_estan: {
    id: string;
    nombre: string;
    pacientes: number;
    graves: number;
    en_evolucion: number;
    temporales: number;
  }[];
}

/** Solo el jefe: pacientes que lleva cada médico de base hoy (para decidir reasignaciones). */
export async function leerCargaPorMedico(cliente: ClienteSupabase): Promise<CargaPorMedico> {
  const r = (await llamar(cliente, "carga_por_medico", {})) as unknown as CargaPorMedico;
  return { ...r, ya_no_estan: r.ya_no_estan ?? [] };
}

// ── Otro servicio (0151) ───────────────────────────────────────────────────────
export interface ResultadoCambioServicio {
  cambioId: string;
  estado: EstadoEstancia;
  cama: string | null;
  camaAjena: boolean;
  /** "Pasa" a una cama del otro servicio: la cama de Ortopedia que quedó libre. */
  camaLiberada: string | null;
  /** Al deshacer: la cama a la que volvía y ya es de otro paciente; queda en espera (1376). */
  camaPerdida: string | null;
}

const aCambio = (r: unknown): ResultadoCambioServicio => {
  const x = r as {
    cambio_id: string;
    estado: EstadoEstancia;
    cama: string | null;
    cama_ajena: boolean;
    cama_liberada?: string | null;
    cama_ocupada?: string | null;
  };
  return {
    camaPerdida: x.cama_ocupada ?? null,
    cambioId: x.cambio_id,
    estado: x.estado,
    cama: x.cama,
    camaAjena: x.cama_ajena,
    camaLiberada: x.cama_liberada ?? null,
  };
};

/**
 * Pasa a otro servicio / manejo conjunto: a cargo de ese servicio (actualización diaria) y, si
 * se va a una cama del otro servicio (`conserva: false`), su cama de Ortopedia se libera ya.
 * `cama` vacía con `conserva: false` = "no sé la cama" (queda "Sin cama" y su pendiente).
 */
export async function pasarAOtroServicio(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    servicio: string;
    motivo: string;
    conserva: boolean;
    cama?: string;
    visto?: VistoParaLaBase;
  },
): Promise<ResultadoCambioServicio> {
  return aCambio(
    await llamar(
      cliente,
      "fn_pasa_a_otro_servicio",
      sinVacios({
        p_estancia: estanciaId,
        p_servicio: d.servicio,
        p_motivo: d.motivo,
        p_conserva: d.conserva,
        p_cama: d.cama,
        p_visto: d.visto as unknown as Json | undefined,
      }),
    ),
  );
}

/** Regresa a Ortopedia: a una cama (validada: única) o "se queda en la misma" (`misma`). */
export async function regresarAOrtopedia(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { cama?: string | null; misma?: boolean; nota?: string; clave?: string },
): Promise<ResultadoCambioServicio> {
  return aCambio(
    await llamar(
      cliente,
      "fn_regresa_ortopedia",
      sinVacios({
        p_estancia: estanciaId,
        p_cama: d.cama ?? undefined,
        p_misma: d.misma,
        p_nota: d.nota,
        p_clave_idempotencia: d.clave,
      }),
    ),
  );
}

/** Deshace "Pasa a otro servicio" o "Regresa a Ortopedia" (10 min; quien lo hizo o el jefe). */
export async function deshacerCambioServicio(
  cliente: ClienteSupabase,
  cambioId: string,
): Promise<ResultadoCambioServicio> {
  return aCambio(await llamar(cliente, "fn_deshacer_cambio_servicio", { p_cambio: cambioId }));
}

/**
 * Responde "¿Va a requerir cirugía?": Sí → protocolo; No → seguimiento con actualización diaria. `material`: «¿Requiere
 * material?», en el mismo guardado (undefined: ya estaba contestado). `visto`: lo que se veía al abrir (1474).
 */
export async function responderRequiereCirugia(
  cliente: ClienteSupabase,
  estanciaId: string,
  requiere: boolean,
  d: { material?: boolean; visto: CirugiaYMaterialVistos; clave?: string },
): Promise<{ estado: EstadoEstancia; requiereProtocolo: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_responder_cirugia",
    sinVacios({
      p_estancia: estanciaId,
      p_requiere: requiere,
      p_material: d.material,
      p_visto: d.visto as unknown as Json,
      p_clave: d.clave,
    }),
  )) as unknown as { estado: EstadoEstancia; requiere_protocolo: boolean };
  return { estado: r.estado, requiereProtocolo: r.requiere_protocolo };
}

/** Servicios del catálogo de interconsultas (Medicina interna, Cardiología…), activos. */
export async function leerServiciosInterconsulta(cliente: ClienteSupabase): Promise<string[]> {
  const { data, error } = await cliente
    .from("cat_servicios_interconsulta")
    .select("nombre")
    .eq("activo", true)
    .order("nombre", { ascending: true });
  if (error) throw errorCenso(error);
  return (data ?? []).map((x) => x.nombre);
}

// ── Programar cirugía (0152, 0451): sin pregunta; «Algo lo detiene» es opcional ──────
/** Material, piel o infección, u otro (estos dos, con texto). */
export async function detenerProgramar(
  cliente: ClienteSupabase,
  pendienteId: string,
  d: { motivo: MotivoDetencion; texto?: string; clave?: string },
): Promise<{ detencionId: string; pendienteId: string | null; sigueEnListos: boolean }> {
  const r = (await llamar(
    cliente,
    "fn_detener_programar",
    sinVacios({
      p_pendiente: pendienteId,
      p_motivo: d.motivo,
      p_texto: d.texto,
      p_clave_idempotencia: d.clave,
    }),
  )) as unknown as { detencion_id: string; pendiente_id: string | null; sigue_en_listos?: boolean };
  return {
    detencionId: r.detencion_id,
    pendienteId: r.pendiente_id,
    sigueEnListos: Boolean(r.sigue_en_listos),
  };
}

/** Deshace la detención (10 min, quien la puso o el jefe). */
export async function quitarDetencion(
  cliente: ClienteSupabase,
  detencionId: string,
): Promise<void> {
  await llamar(cliente, "fn_quitar_detencion", { p_detencion: detencionId });
}

// ── Camino 2: «Programar sin protocolo / de urgencia» (0641) ────────────────────────
/** Deshace la excepción (quien la puso o el jefe): vuelve el camino normal. */
export async function deshacerSinProtocolo(
  cliente: ClienteSupabase,
  excepcionId: string,
): Promise<{ estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_deshacer_sin_protocolo", { p_excepcion: excepcionId })) as {
    estado: EstadoEstancia;
  };
  return { estado: r.estado };
}

/** Lo que la base sabe antes de «Programar sin protocolo quirúrgico» (app.programar_directo_ver, 1509). */
export interface ProgramarDirectoVer {
  puede: boolean;
  faltan: MotivoProtocolo[];
  /** Lo que no deja, o null. `clave`: programado, grave, detenido, listo o labs_alterados. */
  impide: { clave: string; texto: string } | null;
  vigente: ProgramarDirecto | null;
}

export async function verProgramarDirecto(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<ProgramarDirectoVer> {
  return (await llamar(cliente, "programar_directo_ver", {
    p_estancia: estanciaId,
  })) as unknown as ProgramarDirectoVer;
}

/** «Programar sin protocolo quirúrgico» (1509): queda quién, cuándo y qué faltaba. Idempotente. */
export async function programarDirecto(
  cliente: ClienteSupabase,
  estanciaId: string,
  clave?: string,
): Promise<{ id: string }> {
  const r = (await llamar(cliente, "fn_programar_directo", {
    p_estancia: estanciaId,
    p_clave: clave,
  })) as { id: string };
  return { id: r.id };
}

/** Lo deshace quien lo puso o el jefe, mientras no esté programado. */
export async function deshacerProgramarDirecto(
  cliente: ClienteSupabase,
  directaId: string,
): Promise<{ id: string }> {
  const r = (await llamar(cliente, "fn_deshacer_programar_directo", { p_directa: directaId })) as {
    id: string;
  };
  return { id: r.id };
}

/**
 * «Programar de todos modos» con laboratorios alterados (0960): jefe y médicos de base, motivo
 * obligatorio; si además falta protocolo, la base pone también la marca de 0641. Idempotente.
 */
export async function programarConLabsAlterados(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { motivo: MotivoSinProtocolo; nota?: string; clave?: string },
): Promise<{ excepcionId: string; estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_programar_con_labs_alterados", {
    p_estancia: estanciaId,
    p_motivo: d.motivo,
    p_nota: d.nota,
    p_clave_idempotencia: d.clave,
  })) as { excepcion_id: string; estado: EstadoEstancia };
  return { excepcionId: r.excepcion_id, estado: r.estado };
}

/** Deshace «Programar de todos modos» (quien la puso o el jefe): los valores vuelven a detener. */
export async function deshacerLabsAlterados(
  cliente: ClienteSupabase,
  excepcionId: string,
): Promise<{ estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_deshacer_labs_alterados", {
    p_excepcion: excepcionId,
  })) as { estado: EstadoEstancia };
  return { estado: r.estado };
}

// ── «Iniciar protocolo quirúrgico» (0510) ────────────────────────────────────────
/** La propuesta: cada renglón del protocolo con lo que ya tiene el paciente. */
export async function leerProtocoloPropuesto(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<ProtocoloPropuesto> {
  return propuestaDesdeBase(
    await llamar(cliente, "fn_protocolo_propuesto", { p_estancia: estanciaId }),
  );
}

/**
 * Nacen los marcados en su primer tiempo; idempotente por clave (doble toque). `requiereMaterial`: «¿Requiere material?», en el
 * mismo guardado (undefined: ya estaba contestado). `visto`: lo que se veía al abrir (1474).
 */
export async function iniciarProtocolo(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    tipos: readonly RenglonTipo[];
    requiereMaterial?: boolean;
    visto: CirugiaYMaterialVistos;
    clave?: string;
  },
): Promise<{ inicioId: string; pedidos: string[]; omitidos: string[]; estado: EstadoEstancia }> {
  const r = (await llamar(
    cliente,
    "fn_iniciar_protocolo",
    sinVacios({
      p_estancia: estanciaId,
      p_tipos: [...d.tipos],
      p_clave: d.clave,
      p_requiere_material: d.requiereMaterial,
      p_visto: d.visto as unknown as Json,
    }),
  )) as unknown as {
    inicio_id: string;
    pedidos?: string[];
    omitidos?: string[];
    estado: EstadoEstancia;
  };
  return {
    inicioId: r.inicio_id,
    pedidos: r.pedidos ?? [],
    omitidos: r.omitidos ?? [],
    estado: r.estado,
  };
}

/** «Deshacer» (10 min, quien lo inició o el jefe): lo ya pedido se queda. */
export async function deshacerInicioProtocolo(
  cliente: ClienteSupabase,
  inicioId: string,
): Promise<{ cancelados: number; quedan: number }> {
  const r = (await llamar(cliente, "fn_deshacer_inicio_protocolo", {
    p_inicio: inicioId,
  })) as unknown as {
    cancelados?: number;
    quedan?: string[];
  };
  return { cancelados: r.cancelados ?? 0, quedan: r.quedan?.length ?? 0 };
}

// ── «Dar de alta» al paciente al corriente (0530) ──────────────────────────────
export interface AltaGuardada {
  altaId: string;
  /** Día tentativo («AAAA-MM-DD») y días desde hoy (calendario de la unidad). */
  fecha: string;
  dias: number;
  estado: EstadoEstancia;
  /** El día de antes, al cambiarlo (para «Deshacer»). */
  fechaAnterior: string | null;
}

function altaGuardada(x: unknown): AltaGuardada {
  const r = x as {
    alta_id: string;
    fecha: string;
    dias?: number;
    estado: EstadoEstancia;
    fecha_anterior?: string | null;
  };
  return {
    altaId: r.alta_id,
    fecha: r.fecha,
    dias: r.dias ?? 0,
    estado: r.estado,
    fechaAnterior: r.fecha_anterior ?? null,
  };
}

/** Día pedido: `dias` (0 hoy, 1 mañana…) o una fecha escrita. */
export type DiaAlta = { dias: number } | { fecha: string };

/**
 * Inicia el alta: hoy → listo para alta; otro día → prealta con esa fecha. La base rechaza si
 * todavía hay algo vivo. Idempotente por clave (doble toque).
 */
export async function darDeAlta(
  cliente: ClienteSupabase,
  estanciaId: string,
  dia: DiaAlta,
  clave?: string,
): Promise<AltaGuardada> {
  return altaGuardada(
    await llamar(
      cliente,
      "fn_dar_de_alta",
      sinVacios({
        p_estancia: estanciaId,
        p_dias: "dias" in dia ? dia.dias : undefined,
        p_fecha: "fecha" in dia ? dia.fecha : undefined,
        p_clave: clave,
      }),
    ),
  );
}

/** Cambia el día del alta iniciada (si se complica o mejora antes). */
export async function cambiarFechaAlta(
  cliente: ClienteSupabase,
  altaId: string,
  dia: DiaAlta,
): Promise<AltaGuardada> {
  return altaGuardada(
    await llamar(
      cliente,
      "fn_cambiar_fecha_alta",
      sinVacios({
        p_alta: altaId,
        p_dias: "dias" in dia ? dia.dias : undefined,
        p_fecha: "fecha" in dia ? dia.fecha : undefined,
      }),
    ),
  );
}

/** Cancela el alta iniciada: vuelve al estado de antes. También es el «Deshacer». */
export async function cancelarAlta(
  cliente: ClienteSupabase,
  altaId: string,
): Promise<{ estado: EstadoEstancia }> {
  const r = (await llamar(cliente, "fn_cancelar_alta", { p_alta: altaId })) as unknown as {
    estado: EstadoEstancia;
  };
  return { estado: r.estado };
}

/** Lo que devuelve «Diferir alta» (0550). */
export interface AltaDiferida {
  diferidaId: string;
  estado: EstadoEstancia;
  grave: boolean;
}

/**
 * «Diferir alta»: el paciente de alta pasa a en evolución y, si está grave, queda marcado grave con
 * su motivo. La base rechaza si no está de alta. Idempotente por clave. `pendienteId`: el pendiente
 * recién agregado que lo motivó (si vino de «Agregar pendiente»).
 */
export async function diferirAlta(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { grave: boolean; motivo?: string; pendienteId?: string },
  clave?: string,
): Promise<AltaDiferida> {
  const r = (await llamar(
    cliente,
    "fn_diferir_alta",
    sinVacios({
      p_estancia: estanciaId,
      p_grave: d.grave,
      p_motivo: d.motivo,
      p_pendiente: d.pendienteId,
      p_clave: clave,
    }),
  )) as unknown as { diferida_id: string; estado: EstadoEstancia; grave: boolean };
  return { diferidaId: r.diferida_id, estado: r.estado, grave: Boolean(r.grave) };
}

/**
 * «Deshacer» de «Diferir alta» (10 minutos, quien la difirió o el jefe). El grave que alguien cambió después se queda (1521):
 * `graveDeOtro` dice cómo; null, volvió al de antes.
 */
export async function deshacerDiferirAlta(
  cliente: ClienteSupabase,
  diferidaId: string,
): Promise<{ estado: EstadoEstancia; graveDeOtro: boolean | null }> {
  const r = (await llamar(cliente, "fn_deshacer_diferir_alta", {
    p_diferida: diferidaId,
  })) as unknown as { estado: EstadoEstancia; grave: boolean; grave_de_otro: boolean };
  return { estado: r.estado, graveDeOtro: r.grave_de_otro ? r.grave : null };
}

/**
 * El jefe da por entregada la guardia atrasada (0581): queda registrado que la cerró él, no la
 * guardia. La base exige que sea el jefe (o su suplente), el relevo de ahora y el horario.
 */
export async function darPorEntregada(
  cliente: ClienteSupabase,
  clave: string,
): Promise<{ id: string; entregadaEn: string }> {
  const r = (await llamar(cliente, "fn_dar_por_entregada", {
    p_clave_idempotencia: clave,
  })) as { id: string; entregada_en: string };
  return { id: r.id, entregadaEn: r.entregada_en };
}

/**
 * El jefe pide la entrega (0582): «Entregar la guardia · la pidió el jefe» (o su texto) a todos
 * los residentes, por el mismo camino de los prioritarios. Uno por relevo; se cierra solo al
 * entregarse la guardia.
 */
export async function pedirEntrega(
  cliente: ClienteSupabase,
  nota: string | null,
  clave: string,
): Promise<{ id: string; nota: string }> {
  const r = (await llamar(cliente, "fn_pedir_entrega", {
    p_nota: nota ?? "",
    p_clave_idempotencia: clave,
  })) as { id: string; nota: string };
  return { id: r.id, nota: r.nota };
}
