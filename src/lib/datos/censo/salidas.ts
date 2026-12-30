/**
 * Salidas del censo como casos de uso sin pantalla (docs/auditoria-arquitectura.md §6, punto 3):
 * salida del operado, egreso, alta demorada, traslado a otra unidad, otro servicio, actualizar hoy,
 * grave, cama, protocolo, entrega de guardia y fuera de la unidad. Cada caso recibe el `cliente` de
 * quien captura, valida la forma, ordena las llamadas y traduce el error; la base
 * (app.exigir_captura, RLS y reglas) es la barrera. No conoce Next: quien llama (la acción del
 * servidor, u otro proceso) crea el cliente y, si `refrescar` viene en verdadero, pide datos frescos.
 *
 * Vino de `src/app/(personal)/censo/[estancia]/acciones-salidas.ts`, que quedó como envoltorio:
 * cliente con cookies, una llamada aquí y el refresco.
 */
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  LUGARES_ESPERA,
  motivoCorregido,
  MOTIVOS_SIN_PROTOCOLO,
  RENGLONES_PROTOCOLO,
  type RenglonTipo,
  camaVistaValida,
  esperaVistaValida,
  estadoVistoValido,
  graveVistoValido,
  vistoDelEmbudoValido,
} from "@/lib/dominio/censo";
import type {
  EsperaCama,
  LoVistoDeCama,
  LoVistoDeEspera,
  LoVistoDeEstado,
  LoVistoDeGrave,
  EstadoVisto,
  LugarEspera,
  MotivoSalidaUnidad,
  DecisionPendiente,
  EstadoEstancia,
  MedioEgreso,
  MotivoCorregido,
  SalidaOperado,
  TipoEgreso,
  ValorActualizacion,
  VigilarEntrega,
} from "@/lib/dominio/censo";
import {
  esMotivoSinCirugia,
  YA_ESTABA_EGRESADO,
  type MotivoSinCirugia,
  type OperacionSalida,
  type PlanEgreso,
} from "@/lib/dominio/censo/salidas";
import type { CirugiaDeRegreso, CirugiaQuitada } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { Resultado } from "@/lib/datos/errores";
import type { Choque } from "@/lib/dominio/guardado";
import { cirugiaDelPlanValida } from "./egreso-con-cirugia";
import { codigoFalla, ErrorCenso, type CodigoFalla } from "./errores";
import { fijarEsperaCama } from "./espera";
import {
  deshacerLiberarCama,
  deshacerSalidaUnidad,
  liberarCamaFuera,
  regresarAUnidad,
  salirDeUnidad,
  type ResultadoSalidaUnidad,
} from "./fuera";
import {
  cambiarCama,
  cambiarEstado,
  deshacerEnCenso,
  usarCamaApartada,
  deshacerCambioServicio,
  detenerProgramar,
  quitarDetencion,
  programarSinProtocolo,
  deshacerSinProtocolo,
  programarConLabsAlterados,
  deshacerLabsAlterados,
  pasarAOtroServicio,
  regresarAOrtopedia,
  responderRequiereCirugia,
  contestarMaterial,
  leerMaterialContestado,
  iniciarProtocolo,
  deshacerInicioProtocolo,
  crearPendiente,
  crearPendienteLibre,
  deshacerEgreso,
  egresar,
  marcarAltaDemorada,
  marcarGrave,
  marcarSalidaOperado,
  registrarActualizacionDiaria,
  anularActualizacion,
  entregarGuardia,
  type EntregaCerrada,
  acusarEntrega,
  type AcuseRegistrado,
  guardarVigilar,
  registrarEnvioTercerNivel,
  seVaSinOperarse,
  deshacerSinOperarse,
} from "./operaciones";
import { sesionDeCaptura, type SesionDeCaptura } from "./sesion";
import { ESPERA_TRASLADO } from "@/lib/dominio/censo/salidas";

export type { CodigoFalla };
/**
 * El resultado común (src/lib/datos/errores.ts) con el código grueso del piso. `choque`: otra persona cambió antes lo
 * mismo, o ya egresó: qué hay, quién y cuándo (1419).
 */
export type RespuestaSalida<T = undefined> = Resultado<T, CodigoFalla, { choque?: Choque }>;

/**
 * Lo que devuelve un caso de uso: la respuesta tal cual va al navegador y si hay que pedir datos
 * frescos (Hoy en el piso y el censo). `refrescar` es verdadero cuando se guardó y cuando la base
 * respondió con una regla, un «no encontrado» o un conflicto de versión (lo que se ve ya cambió).
 */
export interface ResultadoSalida<T = undefined> {
  respuesta: RespuestaSalida<T>;
  refrescar: boolean;
}

export interface OpcionesSalida {
  /**
   * Corre con la sesión ya comprobada y antes de tocar la base, fuera de la traducción de errores:
   * la acción del servidor manda aquí a «Elige tu nombre» (`exigirNombre`).
   */
  alCapturar?: (captura: SesionDeCaptura) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION = "Tu sesión terminó. Vuelve a abrir tu enlace para seguir; no se guardó nada.";

/** Falla que no tocó la base: no hay nada que refrescar. */
const sinRefresco = (codigo: CodigoFalla, error: string): ResultadoSalida<never> => ({
  respuesta: { ok: false, codigo, error },
  refrescar: false,
});
/** Falla de forma (lo que llegó no sirve): no se pide sesión ni se toca la base. */
const falla = (error: string) => sinRefresco("dato", error);

/**
 * Corre `hacer` con el cliente y traduce el resultado: el valor, o el error del censo con su código
 * para la interfaz. Sin comprobar la sesión (eso es de `conCapturaDe` o de quien llama).
 */
export async function ejecutarSalida<T>(
  cliente: ClienteSupabase,
  hacer: (c: ClienteSupabase) => Promise<T>,
): Promise<ResultadoSalida<T>> {
  try {
    const valor = await hacer(cliente);
    return { respuesta: { ok: true, valor }, refrescar: true };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      const codigo = codigoFalla(e);
      if (codigo === "sesion") return sinRefresco("sesion", SIN_SESION);
      if (codigo === "regla") {
        return {
          respuesta: {
            ok: false,
            codigo: "regla",
            error: e.message,
            ...(e.choque ? { choque: e.choque } : {}),
          },
          refrescar: true,
        };
      }
      return sinRefresco(codigo, e.message);
    }
    return sinRefresco(
      "red",
      "No sabemos si se guardó. Lo elegido sigue aquí; revísalo antes de repetir.",
    );
  }
}

async function conCaptura<T>(
  cliente: ClienteSupabase,
  opciones: OpcionesSalida | undefined,
  estanciaId: string,
  hacer: (c: ClienteSupabase) => Promise<T>,
): Promise<ResultadoSalida<T>> {
  if (!UUID.test(estanciaId)) return falla("Paciente no válido.");
  const c = await comprobar(sesionDeCaptura(cliente));
  if (c === SIN_COMPROBAR) return sinRefresco("otro", TEXTO_SIN_COMPROBAR);
  if (!c) return sinRefresco("sesion", SIN_SESION);
  opciones?.alCapturar?.(c);
  return ejecutarSalida(cliente, hacer);
}

/**
 * Para quien arma su propio paso (p. ej. una sola operación de `./operaciones`): comprueba el id y
 * la sesión de captura, corre `hacer` y traduce el error igual que los casos de este archivo.
 */
export async function conCapturaDe<T>(
  cliente: ClienteSupabase,
  estanciaId: string,
  hacer: (c: ClienteSupabase) => Promise<T>,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<T>> {
  return conCaptura(cliente, opciones, estanciaId, hacer);
}

const texto = (v: unknown, max = 300) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

/**
 * Candado de alta (0421): con motivo, primero cierra el protocolo («se va sin operarse») y luego
 * hace lo pedido; si lo pedido falla, reabre el protocolo (mejor esfuerzo) para no dejarlo a medias.
 */
async function conSinCirugia<T>(
  c: ClienteSupabase,
  estanciaId: string,
  motivo: MotivoSinCirugia | null | undefined,
  hacer: () => Promise<T>,
): Promise<T> {
  if (!esMotivoSinCirugia(motivo)) return hacer();
  const cierre = await seVaSinOperarse(c, estanciaId, motivo);
  try {
    return await hacer();
  } catch (e) {
    if (cierre.cerrados > 0) await deshacerSinOperarse(c, estanciaId).catch(() => undefined);
    throw e;
  }
}

async function aplicarOperacion(
  c: ClienteSupabase,
  estanciaId: string,
  op: OperacionSalida,
  cirugiaId?: string,
  /** La del guardado: cada pendiente lleva la suya, para no repetirlo si se reintenta (1419). */
  clave?: string,
  visto?: unknown,
) {
  switch (op.tipo) {
    case "salida":
      return marcarSalidaOperado(c, estanciaId, op.salida, {
        motivo: texto(op.motivo),
        cirugiaId: cirugiaId && UUID.test(cirugiaId) ? cirugiaId : undefined,
      });
    case "pendiente":
      if (op.pendiente !== "hb_posquirurgica") throw new Error("pendiente no previsto");
      return crearPendiente(c, estanciaId, op.pendiente, { clave });
    case "pendiente_libre": {
      const t = texto(op.texto, 200);
      if (t) await crearPendienteLibre(c, estanciaId, t, clave);
      return;
    }
    case "grave": {
      const m = texto(op.motivo);
      if (!m) throw new ErrorCenso("dato_invalido", "Escribe por qué está grave.");
      return marcarGrave(c, estanciaId, true, m);
    }
    case "otro_servicio": {
      const m = texto(op.motivo);
      if (!m) throw new ErrorCenso("dato_invalido", "Falta el motivo: es obligatorio.");
      const s = texto(op.servicio, 100);
      if (!s) throw new ErrorCenso("dato_invalido", "Falta el servicio.");
      return pasarAOtroServicio(c, estanciaId, {
        servicio: s,
        motivo: m,
        conserva: op.conserva !== false,
        cama: texto(op.cama, 20)?.toUpperCase(),
        visto: vistoDelEmbudoValido(visto),
      });
    }
    case "tercer_nivel": {
      const f = new Date(op.fecha);
      if (Number.isNaN(f.getTime()))
        throw new ErrorCenso("dato_invalido", "La fecha no es válida.");
      return registrarEnvioTercerNivel(c, estanciaId, {
        fecha: f.toISOString(),
        folio: texto(op.folio, 60),
        destino: texto(op.destino, 120),
      });
    }
  }
}

const SALIDAS: readonly SalidaOperado[] = ["alta", "prealta", "en_evolucion"];

const NO_SE_RECONOCE = "Vuelve a abrir la hoja: no se reconoce lo que se veía.";

/** Una clave por paso, siempre la misma para el mismo guardado. */
const clavePaso = (clave: string, paso: number) =>
  clave.slice(0, -2) + (paso & 0xff).toString(16).padStart(2, "0");

/** Salida del operado: primero la salida (con su motivo) y luego lo que trae consigo. */
export async function guardarSalidaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  cirugiaId: string | null,
  ops: OperacionSalida[],
  /** `visto`: si estaba grave y por qué, al abrir. `loVisto`: lo demás que enseña el embudo, como está ahora su estado (1473). */
  d: { visto: LoVistoDeGrave; loVisto?: unknown; clave: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ estado: EstadoEstancia; prealtaHasta: string | null }>> {
  const primera = ops[0];
  if (!primera || primera.tipo !== "salida" || !SALIDAS.includes(primera.salida))
    return falla("Falta la salida.");
  if (primera.salida === "en_evolucion" && !texto(primera.motivo))
    return falla("En evolución exige el motivo.");
  const visto = graveVistoValido(d.visto);
  if (!visto || !UUID.test(d.clave)) return falla(NO_SE_RECONOCE);
  const grave = ops.find((o) => o.tipo === "grave");
  const porque = grave ? texto(grave.motivo) : undefined;
  if (grave && !porque) return falla("Escribe por qué está grave.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await marcarSalidaOperado(c, estanciaId, primera.salida, {
      motivo: texto(primera.motivo),
      cirugiaId: cirugiaId && UUID.test(cirugiaId) ? cirugiaId : undefined,
      grave: porque,
      visto: { ...vistoDelEmbudoValido(d.loVisto), ...(porque ? visto : {}) },
      clave: clavePaso(d.clave, 0),
    });
    for (const [i, op] of ops.entries())
      if (i > 0 && op !== grave)
        await aplicarOperacion(c, estanciaId, op, cirugiaId ?? undefined, clavePaso(d.clave, i));
    return { estado: r.estado, prealtaHasta: r.prealtaHasta };
  });
}

const TIPOS: readonly TipoEgreso[] = [
  "alta",
  "defuncion",
  "traslado",
  "alta_voluntaria",
  "cambio_servicio",
];
/** Sin medio de egreso: la defunción y el cambio de servicio (sigue en el hospital). */
const SIN_MEDIO: readonly TipoEgreso[] = ["defuncion", "cambio_servicio"];
const MEDIOS: readonly MedioEgreso[] = ["propios_medios", "ambulancia"];
const DECISIONES: readonly DecisionPendiente[] = ["hecho", "no_aplica", "consulta_externa"];

/** Egreso. Con ambulancia que aún no está, la base no egresa: queda en alta demorada. */
export async function egresarCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  plan: PlanEgreso,
  /** Una por envío, la misma al reintentar (1376). */
  clave: string,
  opciones?: OpcionesSalida,
  /** Lo que enseñaba el embudo: si otra persona lo cambió, no se guarda (1459). */
  visto?: unknown,
): Promise<
  ResultadoSalida<{
    egresado: boolean;
    estado: EstadoEstancia;
    egresoEn: string | null;
    egreso: string | null;
    registradoDespues: boolean;
    quitadas: CirugiaQuitada[] | null;
  }>
> {
  if (!TIPOS.includes(plan.tipo)) return falla("Falta el tipo de egreso.");
  if (!SIN_MEDIO.includes(plan.tipo) && (!plan.medio || !MEDIOS.includes(plan.medio)))
    return falla("Falta cómo se va.");
  const servicioDestino = plan.tipo === "cambio_servicio" ? texto(plan.destino, 100) : undefined;
  if (plan.tipo === "cambio_servicio" && !servicioDestino)
    return falla("Falta a qué servicio pasa.");
  const camaDestino =
    plan.tipo === "cambio_servicio" ? texto(plan.cama ?? undefined, 20) : undefined;
  // Hora real (si se registra después): la regla es de la base (ni futura ni antes del ingreso).
  const egresoEn = plan.egresoEn === undefined ? undefined : Date.parse(plan.egresoEn);
  if (egresoEn !== undefined && Number.isNaN(egresoEn)) return falla("Escribe la hora del egreso.");
  const resultado = await conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await egresar(c, estanciaId, {
      tipo: plan.tipo,
      medio: SIN_MEDIO.includes(plan.tipo) ? undefined : plan.medio,
      ambulancia:
        !SIN_MEDIO.includes(plan.tipo) && plan.medio === "ambulancia" ? plan.ambulancia : undefined,
      pendientes: plan.pendientes,
      decisiones: plan.decisiones?.filter(
        (d) => UUID.test(d.pendienteId) && DECISIONES.includes(d.decision),
      ),
      destino: plan.tipo === "traslado" ? texto(plan.destino, 120) : servicioDestino,
      cama: camaDestino?.toUpperCase() ?? null,
      egresoEn: egresoEn === undefined ? undefined : new Date(egresoEn).toISOString(),
      // Con el protocolo abierto (0421) se cierra con su motivo en este mismo guardado: todo o nada.
      sinCirugia:
        plan.sinCirugia && esMotivoSinCirugia(plan.sinCirugia) ? plan.sinCirugia : undefined,
      cirugia: cirugiaDelPlanValida(plan.cirugia),
      clave: UUID.test(clave) ? clave : undefined,
      visto: vistoDelEmbudoValido(visto),
    });
    return {
      egresado: r.egresado,
      estado: r.estado,
      egresoEn: r.egresoEn,
      egreso: r.egreso,
      registradoDespues: r.registradoDespues,
      quitadas: r.quitadas,
    };
  });
  // Ya estaba egresado: volver a leer quitaría de la hoja quién lo egresó, cuándo y qué quedó. El censo se pone al día solo
  // al volver (en vivo).
  return !resultado.respuesta.ok && resultado.respuesta.error.startsWith(YA_ESTABA_EGRESADO)
    ? { ...resultado, refrescar: false }
    : resultado;
}

export interface EgresoQueSeDeshace {
  /** Cuándo se registró el egreso que se ve. */
  egreso: string | null;
  desde: "aviso" | "egresos_de_hoy";
  /** Se enseñó quién lo registró y a qué hora, y se confirmó. */
  deOtraPersona?: boolean;
  /** Pasado el corte (el jefe). */
  motivo?: string;
}

/**
 * «Deshacer» un egreso (1376). Contesta la cama con la que volvió (null si la suya ya la ocupa otro o no tenía) y qué pasó con la
 * cirugía que había quitado (1475).
 */
export async function deshacerEgresoCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: EgresoQueSeDeshace,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cama: string | null; cirugias: CirugiaDeRegreso[] }>> {
  const egreso = d?.egreso;
  if (typeof egreso !== "string" || Number.isNaN(Date.parse(egreso)))
    return falla("Falta qué egreso se deshace.");
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    deshacerEgreso(c, estanciaId, {
      egreso,
      motivo: d.desde === "aviso" ? "Deshecho desde el aviso del egreso" : texto(d.motivo, 120),
      // El aviso es de quien egresó: el de otra persona no se deshace desde ahí.
      deOtraPersona: d.desde === "egresos_de_hoy" && d.deOtraPersona === true,
    }),
  );
}

export async function altaDemoradaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { causa: string; sinCirugia: MotivoSinCirugia | null; visto: LoVistoDeEstado },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  const t = texto(d.causa);
  if (!t) return falla("Falta la causa.");
  const visto = estadoVistoValido(d.visto);
  if (!visto) return falla(NO_SE_RECONOCE);
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    await marcarAltaDemorada(c, estanciaId, t, {
      visto,
      sinCirugia: d.sinCirugia && esMotivoSinCirugia(d.sinCirugia) ? d.sinCirugia : undefined,
    });
    return undefined;
  });
}

/**
 * Deshacer un cambio de estado de un toque (alta demorada, traslado): vuelve al anterior. La base
 * solo deja regresar a «listo para alta» o «prealta» en los 10 minutos siguientes (0422), y solo si sigue como lo dejó
 * quien deshace (`dejo`, 1419).
 */
export async function volverAEstadoCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { a: EstadoVisto; dejo: EstadoVisto },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  const a = estadoVistoValido({ estado: d.a });
  const dejo = estadoVistoValido({ estado: d.dejo });
  if (!a || !dejo) return falla("Nada que deshacer.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    await cambiarEstado(c, estanciaId, a.estado.estado, {
      motivo: texto(a.estado.motivo),
      visto: { ...dejo, deshace: true },
    });
    return undefined;
  });
}

const VALORES: readonly ValorActualizacion[] = [
  "sigue_igual",
  "mejoro",
  "empeoro",
  "puede_irse",
  // "regresa_ortopedia" ya no va aquí: pide la cama (regresaAccion).
];

export async function actualizarHoyCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  valor: ValorActualizacion,
  nota: string,
  clave: string,
  sinCirugia: MotivoSinCirugia | null = null,
  motivo: MotivoCorregido | null = null,
  opciones?: OpcionesSalida,
  visto?: unknown,
): Promise<ResultadoSalida<{ estado: EstadoEstancia; actualizacionId: string }>> {
  if (!VALORES.includes(valor)) return falla("Elige cómo sigue.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await conSinCirugia(c, estanciaId, valor === "puede_irse" ? sinCirugia : null, () =>
      registrarActualizacionDiaria(c, estanciaId, valor, {
        nota: texto(nota, 500),
        clave: UUID.test(clave) ? clave : undefined,
        origen: "embudo",
        motivo: motivoCorregido(motivo),
        visto: vistoDelEmbudoValido(visto),
      }),
    );
    return { estado: r.estado, actualizacionId: r.actualizacion.id };
  });
}

/**
 * «Sigue igual» de un toque desde la lista «Sin actualizar hoy» (0340). Queda quién y cuándo, y
 * el origen «un_toque» para medir el uso. Si ya estaba actualizado hoy, no se duplica
 * (`repetida`).
 */
export async function sigueIgualCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  clave: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ actualizacionId: string; repetida: boolean }>> {
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await registrarActualizacionDiaria(c, estanciaId, "sigue_igual", {
      clave: UUID.test(clave) ? clave : undefined,
      origen: "un_toque",
    });
    return { actualizacionId: r.actualizacion.id, repetida: r.repetida };
  });
}

/** «Deshacer» de la actualización diaria: queda anulada (0340), no se borra. */
export async function anularActualizacionCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  actualizacionId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  if (!UUID.test(actualizacionId)) return falla("Actualización no válida.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    await anularActualizacion(c, actualizacionId);
    return undefined;
  });
}

export async function marcarGraveSalidaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  grave: boolean,
  motivo?: string,
  version?: number,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ version: number }>> {
  const m = texto(motivo);
  if (grave && !m) return falla("Escribe por qué está grave.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const e = await marcarGrave(c, estanciaId, grave, m, version);
    return { version: e.version };
  });
}

const LO_VISTO_NO_SIRVE = "Vuelve a abrir la hoja: no se reconoce la cama que se veía.";

/** Cambio de cama. `visto`: la cama al abrir (1419). `cambio` falso: ya estaba así, no hay qué deshacer. */
export async function cambiarCamaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { cama: string | null; visto: LoVistoDeCama; clave: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cama: string | null; cambio: boolean }>> {
  const t = d.cama === null ? null : texto(d.cama, 20)?.toUpperCase();
  if (d.cama !== null && !t) return falla("Escribe la cama.");
  const visto = camaVistaValida(d.visto);
  if (!visto || !UUID.test(d.clave)) return falla(LO_VISTO_NO_SIRVE);
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await cambiarCama(c, estanciaId, t ?? null, {
      deOtroServicio: visto.cama.ajena,
      visto,
      clave: d.clave,
    });
    return { cama: r.cama, cambio: r.cambio };
  });
}

/** «Liberar y usar» (1419): la cama apartada de quien está fuera pasa a este paciente; cambian los dos o ninguno. */
export async function usarCamaApartadaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { de: string; cama: string; visto: LoVistoDeCama; clave: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cama: string | null }>> {
  const cama = texto(d.cama, 20);
  if (!cama || !UUID.test(d.de)) return falla("Falta qué cama se libera.");
  const visto = camaVistaValida(d.visto);
  if (!visto || !UUID.test(d.clave)) return falla(LO_VISTO_NO_SIRVE);
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    usarCamaApartada(c, estanciaId, { de: d.de, cama, visto, clave: d.clave }),
  );
}

/** Deshace el cambio de cama o «Liberar y usar» que se guardó con la clave `deshace` (1419). */
export async function deshacerCamaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  deshace: string,
  clave: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cama: string | null }>> {
  if (!UUID.test(deshace) || !UUID.test(clave)) return falla("Nada que deshacer.");
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    deshacerEnCenso(c, estanciaId, deshace, clave),
  );
}

/** Traslado a otra unidad; si no estaba en evolución, queda "en evolución" con ese motivo. */
export async function tercerNivelCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  ops: OperacionSalida[],
  /** El estado que se veía, para pasarlo a «en evolución»; null: no se toca. */
  pasarAEvolucion: LoVistoDeEstado | null,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  if (!ops.some((o) => o.tipo === "tercer_nivel")) return falla("Falta la fecha del traslado.");
  const visto = pasarAEvolucion ? estadoVistoValido(pasarAEvolucion) : null;
  if (pasarAEvolucion && !visto) return falla(NO_SE_RECONOCE);
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    // El estado va primero: si otra persona lo cambió, se pregunta antes de guardar nada (1419).
    const dejo = { estado: "en_evolucion", motivo: ESPERA_TRASLADO } as const;
    if (visto) await cambiarEstado(c, estanciaId, dejo.estado, { motivo: dejo.motivo, visto });
    try {
      for (const op of ops) await aplicarOperacion(c, estanciaId, op);
    } catch (e) {
      if (visto)
        await cambiarEstado(c, estanciaId, visto.estado.estado, {
          motivo: visto.estado.motivo ?? undefined,
          visto: { estado: dejo, deshace: true },
        }).catch(() => undefined);
      throw e;
    }
    return undefined;
  });
}

/** Pasa a otro servicio / manejo conjunto (con su cama). Devuelve el cambio para deshacerlo. */
export async function otroServicioCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  op: OperacionSalida,
  opciones?: OpcionesSalida,
  visto?: unknown,
): Promise<ResultadoSalida<{ cambioId: string; camaLiberada: string | null }>> {
  if (op.tipo !== "otro_servicio") return falla("Falta el servicio.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await aplicarOperacion(c, estanciaId, op, undefined, undefined, visto);
    const cambio = r as { cambioId: string; camaLiberada: string | null };
    return { cambioId: cambio.cambioId, camaLiberada: cambio.camaLiberada };
  });
}

/** Regresa a Ortopedia con su cama (o la misma, o en espera). */
export async function regresaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  destino: { misma: true } | { misma: false; cama: string | null },
  clave: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cambioId: string; cama: string | null }>> {
  const cama = destino.misma ? null : destino.cama === null ? null : texto(destino.cama, 20);
  if (!destino.misma && destino.cama !== null && !cama) return falla("Escribe la cama.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await regresarAOrtopedia(c, estanciaId, {
      misma: destino.misma,
      cama: cama?.toUpperCase() ?? null,
      clave: UUID.test(clave) ? clave : undefined,
    });
    return { cambioId: r.cambioId, cama: r.cama };
  });
}

/** Deshace "Pasa a otro servicio" o "Regresa a Ortopedia" en su plazo. `camaPerdida`: la suya, si ya la ocupa otro (1376). */
export async function deshacerCambioServicioCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  cambioId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ camaPerdida: string | null }>> {
  if (!UUID.test(cambioId)) return falla("Cambio no válido.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => ({
    camaPerdida: (await deshacerCambioServicio(c, cambioId)).camaPerdida,
  }));
}

/**
 * "¿Va a requerir cirugía?" (pregunta pendiente del ingreso por otro servicio). Con «Sí» queda para
 * cirugía: «¿Requiere material de osteosíntesis?» (0968), salvo que la estancia ya lo tenga
 * contestado (entonces `requiereMaterial` no viene y no se vuelve a guardar).
 */
export async function responderCirugiaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  requiere: boolean,
  requiereMaterial?: boolean,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ estado: EstadoEstancia }>> {
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const material = requiere === true && typeof requiereMaterial === "boolean";
    if (requiere === true && !material) await exigirMaterialContestado(c, estanciaId);
    const r = await responderRequiereCirugia(c, estanciaId, requiere === true);
    if (material) await contestarMaterial(c, estanciaId, requiereMaterial);
    return { estado: r.estado };
  });
}

/** Sin respuesta de material en la petición, la estancia ya debe tenerla (0968). */
async function exigirMaterialContestado(c: ClienteSupabase, estanciaId: string) {
  if ((await leerMaterialContestado(c, estanciaId)) === null)
    throw new ErrorCenso("dato_invalido", "Contesta si requiere material de osteosíntesis.");
}

/**
 * «Iniciar protocolo quirúrgico» (0510): nacen los renglones marcados en su primer tiempo y el
 * paciente entra (o vuelve) al protocolo. Lo ya pedido no se duplica. Idempotente por clave.
 */
export async function iniciarProtocoloCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  /** `requiereMaterial` null: ya estaba contestado en la estancia y no se volvió a preguntar. */
  d: { tipos: string[]; requiereMaterial: boolean | null; clave?: string },
  opciones?: OpcionesSalida,
): Promise<
  ResultadoSalida<{
    inicioId: string;
    pedidos: string[];
    omitidos: string[];
    estado: EstadoEstancia;
  }>
> {
  const tipos = [...new Set(d.tipos)].filter((t): t is RenglonTipo =>
    RENGLONES_PROTOCOLO.includes(t as RenglonTipo),
  );
  if (tipos.length !== new Set(d.tipos).size)
    return falla("Hay un renglón que no es del protocolo.");
  if (typeof d.requiereMaterial !== "boolean" && d.requiereMaterial !== null)
    return falla("Contesta si requiere material de osteosíntesis.");
  if (d.requiereMaterial === false && tipos.includes("material_osteosintesis"))
    return falla("Dijiste que no requiere material.");
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  const requiereMaterial = d.requiereMaterial;
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    if (requiereMaterial === null) await exigirMaterialContestado(c, estanciaId);
    const r = await iniciarProtocolo(c, estanciaId, { tipos, clave });
    // Sí/No de material (0968): «No» queda distinto de «sin contestar»; con «Sí» el pendiente ya
    // nació con el protocolo (o ya estaba) y no se duplica. Ya contestado: no se toca.
    if (requiereMaterial !== null) await contestarMaterial(c, estanciaId, requiereMaterial);
    return r;
  });
}

/** «Deshacer» de lo anterior (10 min, quien lo inició o el jefe). */
export async function deshacerInicioProtocoloCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  inicioId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cancelados: number; quedan: number }>> {
  if (!UUID.test(inicioId)) return falla("No válido.");
  return conCaptura(cliente, opciones, estanciaId, (c) => deshacerInicioProtocolo(c, inicioId));
}

const MOTIVOS_DETENCION = ["material", "piel_infeccion", "otro"] as const;

/**
 * Programar sin pregunta (0451): «Algo lo detiene», opcional, para quien programa. Material lo
 * deja en Listos con su leyenda; piel o infección y «Otro» (con lo que se va
 * a hacer) lo sacan hasta que se resuelva su pendiente. Idempotente por clave (doble toque).
 */
export async function detenerProgramarCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  pendienteId: string,
  d: { motivo: string; texto?: string; clave?: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ detencionId: string; sigueEnListos: boolean }>> {
  if (!UUID.test(pendienteId)) return falla("Pendiente no válido.");
  const motivo = MOTIVOS_DETENCION.find((m) => m === d.motivo);
  if (!motivo) return falla("Elige qué lo detiene.");
  const escrito = texto(d.texto, 200);
  if ((motivo === "piel_infeccion" || motivo === "otro") && !escrito)
    return falla("Escribe qué se va a hacer.");
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await detenerProgramar(c, pendienteId, {
      motivo,
      texto: motivo === "piel_infeccion" || motivo === "otro" ? escrito : undefined,
      clave,
    });
    return { detencionId: r.detencionId, sigueEnListos: r.sigueEnListos };
  });
}

/**
 * Camino 2 (0641): programar sin protocolo completo. Jefe y médicos de base (la base lo comprueba
 * desde la sesión); motivo obligatorio («Otro» con texto). Idempotente por clave.
 */
export async function programarSinProtocoloCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { motivo: string; nota?: string; clave?: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ excepcionId: string; estado: EstadoEstancia }>> {
  const motivo = MOTIVOS_SIN_PROTOCOLO.find((m) => m === d.motivo);
  if (!motivo) return falla("Elige el motivo.");
  const nota = texto(d.nota, 300);
  if (motivo === "otro" && !nota) return falla("Escribe el motivo.");
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    programarSinProtocolo(c, estanciaId, { motivo, nota: nota || undefined, clave }),
  );
}

/** Deshace «Sin protocolo completo» (quien la puso o el jefe): vuelve el camino normal. */
export async function deshacerSinProtocoloCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  excepcionId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ estado: EstadoEstancia }>> {
  if (!UUID.test(excepcionId)) return falla("No válido.");
  return conCaptura(cliente, opciones, estanciaId, (c) => deshacerSinProtocolo(c, excepcionId));
}

/**
 * «Programar de todos modos» (0960): Hb para transfundir o glucosa no operable. Los mismos de 0641
 * (jefe y médicos de base; la base lo comprueba desde la sesión), el mismo motivo obligatorio.
 */
export async function programarConLabsAlteradosCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { motivo: string; nota?: string; clave?: string },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ excepcionId: string; estado: EstadoEstancia }>> {
  const motivo = MOTIVOS_SIN_PROTOCOLO.find((m) => m === d.motivo);
  if (!motivo) return falla("Elige el motivo.");
  const nota = texto(d.nota, 300);
  if (motivo === "otro" && !nota) return falla("Escribe el motivo.");
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    programarConLabsAlterados(c, estanciaId, { motivo, nota: nota || undefined, clave }),
  );
}

/** Deshace «Programar de todos modos» (quien la puso o el jefe). */
export async function deshacerLabsAlteradosCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  excepcionId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ estado: EstadoEstancia }>> {
  if (!UUID.test(excepcionId)) return falla("No válido.");
  return conCaptura(cliente, opciones, estanciaId, (c) => deshacerLabsAlterados(c, excepcionId));
}

/** Deshace la detención en su plazo (10 min, quien la puso o el jefe). */
export async function quitarDetencionCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  detencionId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  if (!UUID.test(detencionId)) return falla("No válido.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    await quitarDetencion(c, detencionId);
    return undefined;
  });
}

/**
 * Cierra la entrega de guardia (0185): de guardia a guardia, con el conteo por sección. Qué
 * guardia entrega y cuál recibe lo decide la base (la rotación); solo la cierra un residente.
 * Idempotente por clave (doble toque).
 */
export async function entregarGuardiaCaso(
  cliente: ClienteSupabase,
  clave: string,
  pacientes: number,
  secciones: Record<string, number>,
  /** Guardias que mostraba la pantalla (la base comprueba que el relevo siga siendo ese). */
  relevo: { entrega: string; recibe: string } | null = null,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<EntregaCerrada>> {
  if (!UUID.test(clave)) return falla("Vuelve a intentarlo.");
  if (relevo && !(UUID.test(relevo.entrega) && UUID.test(relevo.recibe)))
    return falla("Vuelve a intentarlo.");
  const conteo = Object.fromEntries(
    Object.entries(secciones)
      .filter(([k, v]) => /^[a-z_]{1,30}$/.test(k) && Number.isInteger(v) && v >= 0)
      .slice(0, 12),
  );
  // conCaptura valida un UUID cualquiera: aquí, la clave de la entrega (ya validada arriba).
  return conCaptura(cliente, opciones, clave, (c) =>
    entregarGuardia(c, {
      clave,
      pacientes: Math.max(0, Math.trunc(pacientes) || 0),
      secciones: conteo,
      relevo: relevo ? { entrega: relevo.entrega, recibe: relevo.recibe } : null,
    }),
  );
}

/** «Recibido» de la guardia que entra (0330): un toque; la base dice quién puede y hasta cuándo. */
export async function acusarEntregaCaso(
  cliente: ClienteSupabase,
  entregaId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<AcuseRegistrado>> {
  if (!UUID.test(entregaId)) return falla("Vuelve a intentarlo.");
  return conCaptura(cliente, opciones, entregaId, (c) => acusarEntrega(c, entregaId));
}

/** Sugerencias de «Qué vigilar» que se aceptan (las de la tarjeta; la base acota el resto). */
const MAX_ETIQUETAS_VIGILAR = 8;

/** «Qué vigilar» de un paciente en la entrega (0330). Opcional; se guarda al tocar. */
export async function guardarVigilarCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  etiquetas: readonly string[],
  textoLibre: string | null,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<VigilarEntrega>> {
  const limpias = [
    ...new Set(
      (Array.isArray(etiquetas) ? etiquetas : [])
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, 40))
        .filter(Boolean),
    ),
  ].slice(0, MAX_ETIQUETAS_VIGILAR);
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    guardarVigilar(c, { estanciaId, etiquetas: limpias, texto: texto(textoLibre, 280) ?? null }),
  );
}

// ── Fuera de la unidad (0166) ──────────────────────────────────────────────────
const MOTIVOS_SALIDA_UNIDAD: readonly MotivoSalidaUnidad[] = [
  "estudio",
  "interconsulta",
  "procedimiento",
  "otro",
];
const instanteValido = (v: string | null | undefined) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined;

/**
 * Sale de la unidad: destino, motivo, hora (null = ahora, la pone la base) y si se guarda su cama
 * (null = no tiene cama propia: no se pregunta).
 */
export async function saleDeUnidadCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    destino: string;
    motivo: MotivoSalidaUnidad;
    motivoTexto?: string;
    salioEn: string | null;
    guardaCama: boolean | null;
    /** La cama al abrir: solo se libera esa (1376) y, si otra persona la cambió, se pregunta (1419). */
    visto: LoVistoDeCama;
  },
  clave: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<ResultadoSalidaUnidad>> {
  const destino = texto(d.destino, 120);
  if (!destino) return falla("Indica a qué unidad va.");
  if (!MOTIVOS_SALIDA_UNIDAD.includes(d.motivo)) return falla("Elige a qué va.");
  const motivoTexto = d.motivo === "otro" ? texto(d.motivoTexto, 120) : undefined;
  if (d.motivo === "otro" && !motivoTexto) return falla("Escribe a qué va.");
  if (d.salioEn !== null && !instanteValido(d.salioEn)) return falla("Revisa la hora de salida.");
  const visto = camaVistaValida(d.visto);
  if (!visto) return falla(LO_VISTO_NO_SIRVE);
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    salirDeUnidad(c, estanciaId, {
      destino,
      motivo: d.motivo,
      motivoTexto,
      salioEn: instanteValido(d.salioEn),
      clave: UUID.test(clave) ? clave : undefined,
      guardaCama: typeof d.guardaCama === "boolean" ? d.guardaCama : undefined,
      cama: texto(visto.cama.cama ?? undefined, 20),
      visto,
    }),
  );
}

/**
 * Regresó (null = ahora). Si su cama se liberó: `destino` con la cama o "en espera". Idempotente
 * por clave (doble toque).
 */
export async function regresoAUnidadCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  regresoEn: string | null,
  clave: string,
  destino: { cama: string; visto: LoVistoDeCama } | { enEspera: true } | null = null,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<ResultadoSalidaUnidad>> {
  if (regresoEn !== null && !instanteValido(regresoEn)) return falla("Revisa la hora de regreso.");
  const cama = destino && "cama" in destino ? texto(destino.cama, 20)?.toUpperCase() : undefined;
  if (destino && "cama" in destino && !cama) return falla("Elige la cama.");
  const visto = destino && "cama" in destino ? camaVistaValida(destino.visto) : undefined;
  if (visto === null) return falla(LO_VISTO_NO_SIRVE);
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    regresarAUnidad(c, estanciaId, {
      regresoEn: instanteValido(regresoEn),
      clave: UUID.test(clave) ? clave : undefined,
      cama,
      enEspera: !!destino && "enEspera" in destino,
      visto,
    }),
  );
}

/**
 * Libera la cama apartada de quien sigue fuera (su ficha o "Liberar y usar" al elegir cama). Va
 * con la sesión de quien captura: la base comprueba servicio, que esté fuera y que siga en esa cama.
 */
export async function liberarCamaFueraCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  cama: string,
  clave: string,
  /** La cama al abrir (1419); el ingreso, que la libera para otro paciente, solo la nombra. */
  loVisto: LoVistoDeCama | null,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<ResultadoSalidaUnidad>> {
  const esa = texto(cama, 20);
  if (!esa) return falla("Falta qué cama se libera.");
  const visto = loVisto ? camaVistaValida(loVisto) : undefined;
  if (visto === null) return falla(LO_VISTO_NO_SIRVE);
  return conCaptura(cliente, opciones, estanciaId, (c) =>
    liberarCamaFuera(c, estanciaId, esa, UUID.test(clave) ? clave : undefined, visto),
  );
}

/** Deshace la liberación en su plazo (10 min) si la cama sigue libre. */
export async function deshacerLiberarCamaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  salidaId: string,
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<{ cama: string | null }>> {
  if (!UUID.test(salidaId)) return falla("Salida no válida.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await deshacerLiberarCama(c, salidaId);
    return { cama: r.cama ?? null };
  });
}

/** Deshace la salida o el regreso en su plazo (10 min, quien lo hizo o el jefe). */
export async function deshacerFueraCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  salidaId: string,
  que: "salida" | "regreso",
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida> {
  if (!UUID.test(salidaId)) return falla("Salida no válida.");
  if (que !== "salida" && que !== "regreso") return falla("Nada que deshacer.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    await deshacerSalidaUnidad(c, salidaId, que);
    return undefined;
  });
}

// ── Espera de cama (0193) ──────────────────────────────────────────────────────
/**
 * Dónde espera cama (lugar y detalle; 0410) y, si se da, desde cuándo: la llegada, o la hora del
 * cambio si cambió de lugar (p. ej. pasó de urgencias a recuperación).
 */
export async function esperaCamaCaso(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    lugar: LugarEspera;
    detalle: string;
    desde: string | null;
    /** Como se veía al abrir: lo que no se tocó se queda como está ahora (1419). */
    visto: LoVistoDeEspera;
    clave: string;
  },
  opciones?: OpcionesSalida,
): Promise<ResultadoSalida<EsperaCama>> {
  if (!LUGARES_ESPERA.includes(d.lugar)) return falla("Elige dónde espera.");
  const detalle = texto(d.detalle, 40);
  if (d.lugar === "otro" && !detalle) return falla("Escribe dónde espera.");
  if (d.desde !== null && !instanteValido(d.desde)) return falla("Revisa la hora.");
  const visto = esperaVistaValida(d.visto);
  if (!visto || !UUID.test(d.clave))
    return falla("Vuelve a abrirlo: no se reconoce lo que se veía.");
  return conCaptura(cliente, opciones, estanciaId, async (c) => {
    const r = await fijarEsperaCama(c, estanciaId, {
      lugar: d.lugar,
      detalle,
      desde: instanteValido(d.desde),
      visto,
      clave: d.clave,
    });
    return {
      id: r.id,
      lugar: r.lugar,
      detalle: r.detalle ?? null,
      desde: r.desde,
      aproximada: r.aproximada ?? false,
    };
  });
}
