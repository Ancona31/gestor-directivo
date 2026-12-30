"use server";

import { revalidatePath } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import {
  type EntregaCerrada,
  type AcuseRegistrado,
  registrarEnvioTercerNivel,
  sesionDeCaptura,
  deshacerSinOperarse,
  type ResultadoSalidaUnidad,
} from "@/lib/datos/censo";
import { exigirNombre } from "@/lib/datos/censo/exigir-captura";
import {
  guardarSalidaCaso,
  egresarCaso,
  deshacerEgresoCaso,
  type EgresoQueSeDeshace,
  altaDemoradaCaso,
  volverAEstadoCaso,
  actualizarHoyCaso,
  sigueIgualCaso,
  anularActualizacionCaso,
  marcarGraveSalidaCaso,
  cambiarCamaCaso,
  deshacerCamaCaso,
  usarCamaApartadaCaso,
  tercerNivelCaso,
  otroServicioCaso,
  regresaCaso,
  deshacerCambioServicioCaso,
  responderCirugiaCaso,
  iniciarProtocoloCaso,
  deshacerInicioProtocoloCaso,
  detenerProgramarCaso,
  programarDirectoCaso,
  deshacerProgramarDirectoCaso,
  deshacerSinProtocoloCaso,
  programarConLabsAlteradosCaso,
  deshacerLabsAlteradosCaso,
  quitarDetencionCaso,
  entregarGuardiaCaso,
  acusarEntregaCaso,
  guardarVigilarCaso,
  saleDeUnidadCaso,
  regresoAUnidadCaso,
  liberarCamaFueraCaso,
  deshacerLiberarCamaCaso,
  deshacerFueraCaso,
  esperaCamaCaso,
  ejecutarSalida,
  type OpcionesSalida,
  type RespuestaSalida,
  type ResultadoSalida,
} from "@/lib/datos/censo/salidas";
import { clienteServidor } from "@/lib/datos/servidor";
import type {
  EsperaCama,
  LoVistoDeCama,
  LoVistoDeEspera,
  LoVistoDeEstado,
  LoVistoDelEmbudo,
  LoVistoDeGrave,
  LoVistoDeCirugiaYMaterial,
  EstadoVisto,
  LugarEspera,
  MotivoSalidaUnidad,
  EstadoEstancia,
  ValorActualizacion,
  VigilarEntrega,
  MotivoCorregido,
} from "@/lib/dominio/censo";
import type { CirugiaDeRegreso, CirugiaQuitada } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { MotivoSinCirugia, OperacionSalida, PlanEgreso } from "@/lib/dominio/censo/salidas";

/**
 * Acciones de los embudos de salida (salida del operado, egreso, alta demorada, traslado a otra unidad,
 * otro servicio, actualizar hoy, grave y cama). Corren con la sesión de quien captura; la base
 * (app.exigir_captura, RLS y reglas) es la barrera. La forma, el orden de las llamadas y la
 * traducción del error viven en `src/lib/datos/censo/salidas.ts` (un caso de uso por acción); aquí
 * solo se crea el cliente con las cookies, se llama al caso y se piden datos frescos al terminar
 * (Hoy en el piso y el censo).
 */

export type { CodigoFalla, RespuestaSalida } from "@/lib/datos/censo/salidas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION = "Tu sesión terminó. Vuelve a abrir tu enlace para seguir; no se guardó nada.";
/**
 * Datos frescos para Hoy en el piso y el censo al volver, SIN volver a pintar la página del embudo
 * (con `refresh()` el paciente egresado desaparecería bajo la pantalla "Hecho" y su Deshacer).
 */
function refrescarPiso() {
  revalidatePath("/censo");
  revalidatePath("/hoy");
}

/** Un dispositivo sin nombre elegido va a «Elige tu nombre» antes de tocar la base. */
const AL_CAPTURAR: OpcionesSalida = { alCapturar: exigirNombre };

/** Lo que resolvió el caso de uso: datos frescos si los pide, y la respuesta tal cual. */
function entregar<T>(r: ResultadoSalida<T>): RespuestaSalida<T> {
  if (r.refrescar) refrescarPiso();
  return r.respuesta;
}

async function conCaptura<T>(
  estanciaId: string,
  hacer: (c: Awaited<ReturnType<typeof clienteServidor>>) => Promise<T>,
): Promise<RespuestaSalida<T>> {
  if (!UUID.test(estanciaId)) return { ok: false, codigo: "dato", error: "Paciente no válido." };
  const cliente = await clienteServidor();
  const c = await comprobar(sesionDeCaptura(cliente));
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  exigirNombre(c);
  return entregar(await ejecutarSalida(cliente, hacer));
}

/** Salida del operado: primero la salida (con su motivo) y luego lo que trae consigo. */
export async function registrarSalidaDelOperadoAccion(
  estanciaId: string,
  cirugiaId: string | null,
  ops: OperacionSalida[],
  d: { visto: LoVistoDeGrave; loVisto?: LoVistoDelEmbudo | null; clave: string },
): Promise<RespuestaSalida<{ estado: EstadoEstancia; prealtaHasta: string | null }>> {
  return entregar(
    await guardarSalidaCaso(await clienteServidor(), estanciaId, cirugiaId, ops, d, AL_CAPTURAR),
  );
}

/** Egreso. Con ambulancia que aún no está, la base no egresa: queda en alta demorada. */
export async function egresarAccion(
  estanciaId: string,
  plan: PlanEgreso,
  clave: string,
  visto?: LoVistoDelEmbudo | null,
): Promise<
  RespuestaSalida<{
    egresado: boolean;
    estado: EstadoEstancia;
    egresoEn: string | null;
    egreso: string | null;
    registradoDespues: boolean;
    quitadas: CirugiaQuitada[] | null;
  }>
> {
  return entregar(
    await egresarCaso(await clienteServidor(), estanciaId, plan, clave, AL_CAPTURAR, visto),
  );
}

/**
 * Deshacer ese egreso: el que contestó `egresarAccion` o el que se ve en «Egresos de hoy». Contesta la cama con la que
 * volvió (null: en espera) y qué pasó con su cirugía (1475). El de otra persona, solo confirmado; pasado el corte de las 07:00, solo el jefe (1376).
 */
export async function deshacerEseEgresoAccion(
  estanciaId: string,
  d: EgresoQueSeDeshace,
): Promise<RespuestaSalida<{ cama: string | null; cirugias: CirugiaDeRegreso[] }>> {
  return entregar(await deshacerEgresoCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/** Alta demorada, con el estado que se veía al abrir (1419). */
export async function dejarEnAltaDemoradaAccion(
  estanciaId: string,
  d: { causa: string; sinCirugia: MotivoSinCirugia | null; visto: LoVistoDeEstado },
): Promise<RespuestaSalida> {
  return entregar(await altaDemoradaCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/**
 * Deshacer un cambio de estado de un toque (alta demorada, traslado): vuelve al anterior. La base
 * solo deja regresar a «listo para alta» o «prealta» en los 10 minutos siguientes (0422).
 */
export async function regresarEstadoAccion(
  estanciaId: string,
  d: { a: EstadoVisto; dejo: EstadoVisto },
): Promise<RespuestaSalida> {
  return entregar(await volverAEstadoCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/** «Deshacer» de «se va sin operarse» (0421): reabre el protocolo y vuelve a «recién ingresado». */
export async function deshacerSinOperarseAccion(estanciaId: string): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await deshacerSinOperarse(c, estanciaId);
    return undefined;
  });
}

export async function actualizarHoyAccion(
  estanciaId: string,
  valor: ValorActualizacion,
  nota: string,
  clave: string,
  sinCirugia: MotivoSinCirugia | null = null,
  motivo: MotivoCorregido | null = null,
  visto?: LoVistoDelEmbudo | null,
): Promise<RespuestaSalida<{ estado: EstadoEstancia; actualizacionId: string }>> {
  return entregar(
    await actualizarHoyCaso(
      await clienteServidor(),
      estanciaId,
      valor,
      nota,
      clave,
      sinCirugia,
      motivo,
      AL_CAPTURAR,
      visto,
    ),
  );
}

/**
 * «Sigue igual» de un toque desde la lista «Sin actualizar hoy» (0340). Queda quién y cuándo, y
 * el origen «un_toque» para medir el uso. Si ya estaba actualizado hoy, no se duplica
 * (`repetida`).
 */
export async function sigueIgualAccion(
  estanciaId: string,
  clave: string,
): Promise<RespuestaSalida<{ actualizacionId: string; repetida: boolean }>> {
  return entregar(await sigueIgualCaso(await clienteServidor(), estanciaId, clave, AL_CAPTURAR));
}

/** «Deshacer» de la actualización diaria: queda anulada (0340), no se borra. */
export async function anularActualizacionAccion(
  estanciaId: string,
  actualizacionId: string,
): Promise<RespuestaSalida> {
  return entregar(
    await anularActualizacionCaso(
      await clienteServidor(),
      estanciaId,
      actualizacionId,
      AL_CAPTURAR,
    ),
  );
}

export async function marcarGraveSalidaAccion(
  estanciaId: string,
  grave: boolean,
  motivo?: string,
  version?: number,
): Promise<RespuestaSalida<{ version: number }>> {
  return entregar(
    await marcarGraveSalidaCaso(
      await clienteServidor(),
      estanciaId,
      grave,
      motivo,
      typeof version === "number" ? version : undefined,
      AL_CAPTURAR,
    ),
  );
}

/** Cambio de cama, con la que se veía al abrir y la clave que «Deshacer» usa después (1419). */
export async function ponerCamaAccion(
  estanciaId: string,
  d: { cama: string | null; visto: LoVistoDeCama; clave: string },
): Promise<RespuestaSalida<{ cama: string | null; cambio: boolean }>> {
  return entregar(await cambiarCamaCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/** «Liberar y usar» la cama apartada de quien está fuera: cambian los dos o ninguno (1419). */
export async function usarCamaApartadaAccion(
  estanciaId: string,
  d: { de: string; cama: string; visto: LoVistoDeCama; clave: string },
): Promise<RespuestaSalida<{ cama: string | null }>> {
  return entregar(await usarCamaApartadaCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/** Deshace el cambio de cama o «Liberar y usar» guardado con la clave `deshace`, si sigue como lo dejó (1419). */
export async function deshacerCamaAccion(
  estanciaId: string,
  deshace: string,
  clave: string,
): Promise<RespuestaSalida<{ cama: string | null }>> {
  return entregar(
    await deshacerCamaCaso(await clienteServidor(), estanciaId, deshace, clave, AL_CAPTURAR),
  );
}

/** Traslado a otra unidad; si no estaba en evolución, queda "en evolución" con ese motivo. */
export async function registrarTrasladoAccion(
  estanciaId: string,
  ops: OperacionSalida[],
  pasarAEvolucion: LoVistoDeEstado | null,
): Promise<RespuestaSalida> {
  return entregar(
    await tercerNivelCaso(await clienteServidor(), estanciaId, ops, pasarAEvolucion, AL_CAPTURAR),
  );
}

export async function cancelarTercerNivelAccion(estanciaId: string): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await registrarEnvioTercerNivel(c, estanciaId, null);
    return undefined;
  });
}

/** Pasa a otro servicio / manejo conjunto (con su cama). Devuelve el cambio para deshacerlo. */
export async function otroServicioAccion(
  estanciaId: string,
  op: OperacionSalida,
  visto?: LoVistoDelEmbudo | null,
): Promise<RespuestaSalida<{ cambioId: string; camaLiberada: string | null }>> {
  return entregar(
    await otroServicioCaso(await clienteServidor(), estanciaId, op, AL_CAPTURAR, visto),
  );
}

/** Regresa a Ortopedia con su cama (o la misma, o en espera). */
export async function regresaAccion(
  estanciaId: string,
  destino: { misma: true } | { misma: false; cama: string | null },
  clave: string,
): Promise<RespuestaSalida<{ cambioId: string; cama: string | null }>> {
  return entregar(
    await regresaCaso(await clienteServidor(), estanciaId, destino, clave, AL_CAPTURAR),
  );
}

/** Deshace "Pasa a otro servicio" o "Regresa a Ortopedia" en su plazo. */
export async function deshacerCambioServicioAccion(
  estanciaId: string,
  cambioId: string,
): Promise<RespuestaSalida<{ camaPerdida: string | null }>> {
  return entregar(
    await deshacerCambioServicioCaso(await clienteServidor(), estanciaId, cambioId, AL_CAPTURAR),
  );
}

/**
 * "¿Va a requerir cirugía?" (pregunta pendiente del ingreso por otro servicio). Con «Sí» queda para
 * cirugía: «¿Requiere material de osteosíntesis?» (0968), salvo que la estancia ya lo tenga
 * contestado (entonces `requiereMaterial` no viene y no se vuelve a guardar). Con lo que se veía al abrir (1474).
 */
export async function contestarCirugiaAccion(
  estanciaId: string,
  d: {
    requiere: boolean;
    requiereMaterial?: boolean;
    visto: LoVistoDeCirugiaYMaterial;
    clave: string;
  },
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  return entregar(await responderCirugiaCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/**
 * «Iniciar protocolo quirúrgico» (0510): nacen los renglones marcados en su primer tiempo y el
 * paciente entra (o vuelve) al protocolo. Lo ya pedido no se duplica. Idempotente por clave.
 */
export async function pedirProtocoloAccion(
  estanciaId: string,
  /** `requiereMaterial` null: ya estaba contestado en la estancia y no se volvió a preguntar. */
  d: {
    tipos: string[];
    requiereMaterial: boolean | null;
    visto: LoVistoDeCirugiaYMaterial;
    clave: string;
  },
): Promise<
  RespuestaSalida<{
    inicioId: string;
    pedidos: string[];
    omitidos: string[];
    estado: EstadoEstancia;
  }>
> {
  return entregar(await iniciarProtocoloCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}

/** «Deshacer» de lo anterior (10 min, quien lo inició o el jefe). */
export async function deshacerInicioProtocoloAccion(
  estanciaId: string,
  inicioId: string,
): Promise<RespuestaSalida<{ cancelados: number; quedan: number }>> {
  return entregar(
    await deshacerInicioProtocoloCaso(await clienteServidor(), estanciaId, inicioId, AL_CAPTURAR),
  );
}

/**
 * Programar sin pregunta (0451): «Algo lo detiene», opcional, para quien programa. Material lo
 * deja en Listos con su leyenda; piel o infección y «Otro» (con lo que se va
 * a hacer) lo sacan hasta que se resuelva su pendiente. Idempotente por clave (doble toque).
 */
export async function detenerProgramarAccion(
  estanciaId: string,
  pendienteId: string,
  d: { motivo: string; texto?: string; clave?: string },
): Promise<RespuestaSalida<{ detencionId: string; sigueEnListos: boolean }>> {
  return entregar(
    await detenerProgramarCaso(await clienteServidor(), estanciaId, pendienteId, d, AL_CAPTURAR),
  );
}

/** «Programar sin protocolo quirúrgico» (1509): jefe y médicos de base. Idempotente por clave. */
export async function programarDirectoAccion(
  estanciaId: string,
  clave?: string,
): Promise<RespuestaSalida<{ id: string }>> {
  return entregar(
    await programarDirectoCaso(await clienteServidor(), estanciaId, clave, AL_CAPTURAR),
  );
}

/** Lo deshace quien lo puso o el jefe. */
export async function deshacerProgramarDirectoAccion(
  estanciaId: string,
  directaId: string,
): Promise<RespuestaSalida<{ id: string }>> {
  return entregar(
    await deshacerProgramarDirectoCaso(await clienteServidor(), estanciaId, directaId, AL_CAPTURAR),
  );
}

/** Deshace «Sin protocolo completo» (quien la puso o el jefe): vuelve el camino normal. */
export async function deshacerSinProtocoloAccion(
  estanciaId: string,
  excepcionId: string,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  return entregar(
    await deshacerSinProtocoloCaso(await clienteServidor(), estanciaId, excepcionId, AL_CAPTURAR),
  );
}

/**
 * «Programar de todos modos» (0960): Hb para transfundir o glucosa no operable. Los mismos de 0641
 * (jefe y médicos de base; la base lo comprueba desde la sesión), el mismo motivo obligatorio.
 */
export async function programarConLabsAlteradosAccion(
  estanciaId: string,
  d: { motivo: string; nota?: string; clave?: string },
): Promise<RespuestaSalida<{ excepcionId: string; estado: EstadoEstancia }>> {
  return entregar(
    await programarConLabsAlteradosCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR),
  );
}

/** Deshace «Programar de todos modos» (quien la puso o el jefe). */
export async function deshacerLabsAlteradosAccion(
  estanciaId: string,
  excepcionId: string,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  return entregar(
    await deshacerLabsAlteradosCaso(await clienteServidor(), estanciaId, excepcionId, AL_CAPTURAR),
  );
}

/** Deshace la detención en su plazo (10 min, quien la puso o el jefe). */
export async function quitarDetencionAccion(
  estanciaId: string,
  detencionId: string,
): Promise<RespuestaSalida> {
  return entregar(
    await quitarDetencionCaso(await clienteServidor(), estanciaId, detencionId, AL_CAPTURAR),
  );
}

/**
 * Cierra la entrega de guardia (0185): de guardia a guardia, con el conteo por sección. Qué
 * guardia entrega y cuál recibe lo decide la base (la rotación); solo la cierra un residente.
 * Idempotente por clave (doble toque).
 */
export async function entregarGuardiaAccion(
  clave: string,
  pacientes: number,
  secciones: Record<string, number>,
  /** Guardias que mostraba la pantalla (la base comprueba que el relevo siga siendo ese). */
  relevo: { entrega: string; recibe: string } | null = null,
): Promise<RespuestaSalida<EntregaCerrada>> {
  return entregar(
    await entregarGuardiaCaso(
      await clienteServidor(),
      clave,
      pacientes,
      secciones,
      relevo,
      AL_CAPTURAR,
    ),
  );
}

/** «Recibido» de la guardia que entra (0330): un toque; la base dice quién puede y hasta cuándo. */
export async function acusarEntregaAccion(
  entregaId: string,
): Promise<RespuestaSalida<AcuseRegistrado>> {
  return entregar(await acusarEntregaCaso(await clienteServidor(), entregaId, AL_CAPTURAR));
}

/** «Qué vigilar» de un paciente en la entrega (0330). Opcional; se guarda al tocar. */
export async function guardarVigilarAccion(
  estanciaId: string,
  etiquetas: readonly string[],
  textoLibre: string | null,
): Promise<RespuestaSalida<VigilarEntrega>> {
  return entregar(
    await guardarVigilarCaso(
      await clienteServidor(),
      estanciaId,
      etiquetas,
      textoLibre,
      AL_CAPTURAR,
    ),
  );
}

/**
 * Sale de la unidad: destino, motivo, hora (null = ahora, la pone la base) y si se guarda su cama
 * (null = no tiene cama propia: no se pregunta).
 */
export async function registrarSalidaDeUnidadAccion(
  estanciaId: string,
  d: {
    destino: string;
    motivo: MotivoSalidaUnidad;
    motivoTexto?: string;
    salioEn: string | null;
    guardaCama: boolean | null;
    visto: LoVistoDeCama;
  },
  clave: string,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  return entregar(
    await saleDeUnidadCaso(await clienteServidor(), estanciaId, d, clave, AL_CAPTURAR),
  );
}

/**
 * Regresó (null = ahora). Si su cama se liberó: `destino` con la cama (y la que se veía al abrir) o "en espera".
 * Idempotente por clave (doble toque).
 */
export async function registrarRegresoAccion(
  estanciaId: string,
  regresoEn: string | null,
  clave: string,
  destino: { cama: string; visto: LoVistoDeCama } | { enEspera: true } | null = null,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  return entregar(
    await regresoAUnidadCaso(
      await clienteServidor(),
      estanciaId,
      regresoEn,
      clave,
      destino,
      AL_CAPTURAR,
    ),
  );
}

/** Libera su cama, desde su ficha o Resumen de piso, con la que se veía al tocar (1419). */
export async function liberarSuCamaAccion(
  estanciaId: string,
  visto: LoVistoDeCama,
  clave: string,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  return entregar(
    await liberarCamaFueraCaso(
      await clienteServidor(),
      estanciaId,
      visto?.cama?.cama ?? "",
      clave,
      visto,
      AL_CAPTURAR,
    ),
  );
}

/**
 * Libera la cama apartada de quien sigue fuera para el paciente que está ingresando ("Liberar y usar"). La base
 * comprueba servicio, que esté fuera y que siga en esa cama.
 */
export async function liberarEsaCamaAccion(
  estanciaId: string,
  cama: string,
  clave: string,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  return entregar(
    await liberarCamaFueraCaso(await clienteServidor(), estanciaId, cama, clave, null, AL_CAPTURAR),
  );
}

/** Deshace la liberación en su plazo (10 min) si la cama sigue libre. */
export async function deshacerLiberarCamaAccion(
  estanciaId: string,
  salidaId: string,
): Promise<RespuestaSalida<{ cama: string | null }>> {
  return entregar(
    await deshacerLiberarCamaCaso(await clienteServidor(), estanciaId, salidaId, AL_CAPTURAR),
  );
}

/** Deshace la salida o el regreso en su plazo (10 min, quien lo hizo o el jefe). */
export async function deshacerFueraAccion(
  estanciaId: string,
  salidaId: string,
  que: "salida" | "regreso",
): Promise<RespuestaSalida> {
  return entregar(
    await deshacerFueraCaso(await clienteServidor(), estanciaId, salidaId, que, AL_CAPTURAR),
  );
}

// ── Espera de cama (0193) ──────────────────────────────────────────────────────
/**
 * Dónde espera cama (lugar y detalle; 0410) y, si se da, desde cuándo: la llegada, o la hora del
 * cambio si cambió de lugar (p. ej. pasó de urgencias a recuperación).
 */
export async function anotarDondeEsperaAccion(
  estanciaId: string,
  d: {
    lugar: LugarEspera;
    detalle: string;
    desde: string | null;
    visto: LoVistoDeEspera;
    clave: string;
  },
): Promise<RespuestaSalida<EsperaCama>> {
  return entregar(await esperaCamaCaso(await clienteServidor(), estanciaId, d, AL_CAPTURAR));
}
