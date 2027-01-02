import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { leerMisAsignados } from "@/lib/datos/asignados";
import {
  ErrorCenso,
  fallaCenso,
  leerHistoricoLaboratorios,
  leerRegistroEstancia,
  leerVersionPrioritarios,
} from "@/lib/datos/censo";
import { leerEgresosDeHoy } from "@/lib/datos/censo/egresos";
import { leerPorPaciente } from "@/lib/datos/censo/leer-renglones";
import type { PiezasDelCenso } from "@/lib/datos/censo/lectura";
import { leerCuentasDelPendiente } from "@/lib/datos/censo/donadores";
import { sesionDeCaptura } from "@/lib/datos/censo/sesion";
import { leerCambiosDesde, leerCanalesDeCambios } from "@/lib/datos/cambios";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCanalDelPiso, leerConCursor, leerHuellaEnVivo } from "@/lib/datos/en-vivo";
import { leerGuardiaYVentana } from "@/lib/datos/guardias";
import { leerPedido, type DestinoMaterial } from "@/lib/datos/material/pedido";
import { leerMaterialUsado } from "@/lib/datos/material/usado";
import { leerHistorialDeEstancia, leerHistorialDelPase } from "@/lib/datos/pase";
import { latido } from "@/lib/datos/pendientera";
import { leerPendientesDeHoy } from "@/lib/datos/pendientes-de-hoy";
import { leerDetallesDeResidentes } from "@/lib/datos/personal-lista";
import { leerLoDeHoy, leerLoDelModo, leerPasePorPaciente } from "@/lib/datos/piso";
import { leerCicloEnVivo, leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerConfiguracionQuirofano } from "@/lib/datos/quirofano/configuracion";
import {
  leerCanalQuirofano,
  leerPacientesEnQuirofano,
  leerVersionQuirofano,
} from "@/lib/datos/quirofano/en-vivo";
import { leerAvisosMesa } from "@/lib/datos/quirofano/mesa/avisos";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerCompromisosJunta } from "@/lib/datos/quirofano/mesa/junta";
import * as mesa from "@/lib/datos/quirofano/mesa/lecturas";
import { leerOficial } from "@/lib/datos/quirofano/mesa/oficial";
import {
  releerMiServicio,
  releerUnosMs,
  type PedidoDeUnos,
} from "@/lib/datos/quirofano/mi-servicio/carga";
import { leerMiServicioMes } from "@/lib/datos/quirofano/mi-servicio/lecturas";
import { comprobarEnvio } from "@/lib/datos/quirofano/solicitud-externa-operaciones";
import { leerSeriesDelPiso } from "@/lib/datos/series";
import { confirmarEnviosPendientes } from "@/lib/servidor/envios-por-confirmar";
import type { Dispositivo } from "@/lib/dominio/pendientera";

/**
 * Lo que una pantalla lee sola: el en vivo, los sondeos y lo que se pone al día al montar o al
 * refrescarse. Van por `/api/lecturas/<nombre>` (`leerAparte`, en `src/lib/navegacion/fila.ts`) para no
 * ocupar la fila en la que salen los guardados.
 *
 * Cada una recibe el cliente con la sesión de quien mira y los datos tal como llegaron del navegador,
 * que revisa ella o la función de `src/lib/datos` que llama. El servicio y la unidad los decide la base
 * con la sesión. Ninguna guarda nada de la persona: `latidoDelModo` anota que sigue ahí y
 * `enviosPorConfirmar`, lo que contestó Telegram.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const NO_SE_PUDO = "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

/** Del piso (dispositivo o jefe): si no lo es, o no se pudo saber, lo dice en vez de leer. */
async function delPiso(cliente: ClienteSupabase) {
  const captura = await comprobar(sesionDeCaptura(cliente));
  if (captura === SIN_COMPROBAR) return { captura: null, falla: NO_SE_PUDO_COMPROBAR };
  if (!captura)
    return {
      captura: null,
      falla: { ok: false, error: SESION_VENCIDA, sesionVencida: true } as const,
    };
  return { captura, falla: null };
}

/** `null` si no es del piso o no se pudo leer. */
async function oNada<T>(cliente: ClienteSupabase, leer: () => Promise<T>): Promise<T | null> {
  if ((await delPiso(cliente)).falla) return null;
  return leer().catch(() => null);
}

/** Con lo que salió mal, en palabras. */
async function conMotivo<T>(cliente: ClienteSupabase, leer: () => Promise<T>) {
  const { falla } = await delPiso(cliente);
  if (falla) return falla;
  try {
    return { ok: true as const, valor: await leer() };
  } catch (e) {
    if (e instanceof ErrorCenso) return fallaCenso(e);
    return { ok: false as const, error: NO_SE_PUDO };
  }
}

/**
 * Una pantalla del piso cuando solo cambiaron esos pacientes: sus renglones del censo y lo demás de ella, completo. Con
 * la lista vacía, solo lo demás.
 */
const porPaciente =
  <R>(resto: (c: ClienteSupabase, piezas: Promise<PiezasDelCenso>) => Promise<R>) =>
  (c: ClienteSupabase, d: { estancias: string[] }) =>
    leerConCursor(c, () =>
      oNada(c, () => leerPorPaciente(c, d?.estancias, (piezas) => resto(c, piezas))),
    );
const prioritariosDe = (piezas: Promise<PiezasDelCenso>) => piezas.then((p) => p.prioritarios);

const sinPaciente = { ok: false, error: "No se encontró al paciente." } as const;

export const LECTURAS_APARTE = {
  // ── El registro de cambios (fase 3) ────────────────────────────────────────
  canalesDeCambios: (c: ClienteSupabase) => leerCanalesDeCambios(c),
  cambiosDesde: (c: ClienteSupabase, d: { cursor: string | null }) =>
    leerCambiosDesde(c, d?.cursor ?? null),
  asignadosConCursor: (c: ClienteSupabase) =>
    leerConCursor(c, () => leerMisAsignados(c).catch(() => null)),
  seriesConCursor: (c: ClienteSupabase) =>
    leerConCursor(c, () => oNada(c, () => leerSeriesDelPiso(c))),
  // Solo lo de unos cuantos pacientes; sin `valor`, hay que leer la página.
  // Con los egresos de hoy: si no se pueden leer, se relee la página.
  renglonesDelCenso: porPaciente((c) => leerEgresosDeHoy(c)),
  hoyPorPaciente: porPaciente((c, piezas) =>
    leerLoDeHoy(c, prioritariosDe(piezas), undefined, piezas),
  ),
  pasePorPaciente: (c: ClienteSupabase, d: { estancias: string[] }) =>
    leerConCursor(c, () => oNada(c, () => leerPasePorPaciente(c, d?.estancias))),
  modoPorPaciente: porPaciente((c, piezas) => leerLoDelModo(c, prioritariosDe(piezas))),
  pendientesPorPaciente: porPaciente((c) => leerPendientesDeHoy(c, Promise.resolve(true))),

  // ── Piso ───────────────────────────────────────────────────────────────────
  canalDelPiso: (c: ClienteSupabase) => leerCanalDelPiso(c),
  versionDelPiso: (c: ClienteSupabase) => leerHuellaEnVivo(c),
  misAsignados: (c: ClienteSupabase) => leerMisAsignados(c).catch(() => null),
  versionPrioritarios: (c: ClienteSupabase) => leerVersionPrioritarios(c).catch(() => null),
  seriesDelPiso: (c: ClienteSupabase) => oNada(c, () => leerSeriesDelPiso(c)),
  ventanaDeEntrega: async (c: ClienteSupabase) =>
    (await oNada(c, () => leerGuardiaYVentana(c)))?.ventana ?? null,
  detallesDelPersonal: (c: ClienteSupabase) => conMotivo(c, () => leerDetallesDeResidentes(c)),
  registroDeCambios: async (c: ClienteSupabase, d: { estanciaId: string }) =>
    esId(d?.estanciaId) ? conMotivo(c, () => leerRegistroEstancia(c, d.estanciaId)) : sinPaciente,
  historicoDeLaboratorios: async (c: ClienteSupabase, d: { estanciaId: string }) =>
    esId(d?.estanciaId)
      ? conMotivo(c, () => leerHistoricoLaboratorios(c, d.estanciaId))
      : sinPaciente,
  cuentasDeDonadores: async (c: ClienteSupabase, d: { estanciaId: string; pendienteId: string }) =>
    esId(d?.estanciaId) && esId(d.pendienteId)
      ? conMotivo(c, () => leerCuentasDelPendiente(c, d.estanciaId, d.pendienteId))
      : ({ ok: false, error: "Pendiente desconocido." } as const),
  historialDelPase: async (c: ClienteSupabase, d: { estanciaId: string }) =>
    esId(d?.estanciaId) ? conMotivo(c, () => leerHistorialDelPase(c, d.estanciaId)) : sinPaciente,
  /** `antes`: el `siguiente` de la página anterior (null para la primera). */
  paginaDelHistorial: async (
    c: ClienteSupabase,
    d: { estanciaId: string; antes: string | null },
  ) => {
    if (!esId(d?.estanciaId)) return sinPaciente;
    const { estanciaId, antes = null } = d;
    if (antes !== null && (typeof antes !== "string" || !Number.isFinite(Date.parse(antes))))
      return { ok: false, error: "No se entendió hasta dónde leer." } as const;
    return conMotivo(c, () => leerHistorialDeEstancia(c, estanciaId, antes));
  },
  /** «Sigo aquí» y la versión del modo, para el sondeo. */
  latidoDelModo: async (c: ClienteSupabase, d: { dispositivo: Dispositivo }) =>
    d?.dispositivo === "telefono" || d?.dispositivo === "computadora"
      ? latido(c, d.dispositivo)
      : null,

  /** Los códigos que Telegram ya entregó o no pudo: lo apunta en la bitácora. */
  enviosPorConfirmar: (c: ClienteSupabase) => confirmarEnviosPendientes(c),

  // ── Material ───────────────────────────────────────────────────────────────
  pedidoDeMaterial: async (c: ClienteSupabase, d: DestinoMaterial) => {
    const { falla } = await delPiso(c);
    return falla ?? (await leerPedido(c, d)).resultado;
  },
  materialUsado: async (c: ClienteSupabase, d: { cirugiaId: string }) => {
    const { falla } = await delPiso(c);
    return falla ?? (await leerMaterialUsado(c, d?.cirugiaId)).resultado;
  },

  // ── Quirófano ──────────────────────────────────────────────────────────────
  canalDeQuirofano: (c: ClienteSupabase) => leerCanalQuirofano(c),
  versionDeQuirofano: (c: ClienteSupabase, d: { desde: string; hasta: string }) =>
    leerVersionQuirofano(c, d?.desde, d?.hasta),
  pacientesEnQuirofano: (c: ClienteSupabase, d: { estancias: string[] }) =>
    leerPacientesEnQuirofano(c, d?.estancias),
  configuracionDeQuirofano: (c: ClienteSupabase) => leerConfiguracionQuirofano(c),
  estadoDeLaColegiada: (c: ClienteSupabase) => leerEstadoColegiada(c),
  cicloEnVivo: (c: ClienteSupabase) => leerCicloEnVivo(c),
  miServicio: (c: ClienteSupabase, d: { lunes: string | null; programa: boolean }) =>
    releerMiServicio(c, d),
  /** Solo lo de quienes cambiaron; sin valor, hay que leer completo. */
  miServicioDeUnos: (c: ClienteSupabase, d: PedidoDeUnos) => releerUnosMs(c, d),
  miServicioMes: (c: ClienteSupabase, d: { mes: string }) => leerMiServicioMes(c, d),
  /** ¿Quedó el último envío? La persona sale de la sesión, nunca del navegador. */
  envioDeExterna: async (c: ClienteSupabase, d: { clave: string }) => {
    const { captura, falla } = await delPiso(c);
    if (falla) return falla;
    if (!captura.personalId)
      return { ok: false, error: SESION_VENCIDA, sesionVencida: true } as const;
    return comprobarEnvio(c, `${d?.clave}`, captura.personalId);
  },

  // ── La mesa de la colegiada ────────────────────────────────────────────────
  semanaDeLaMesa: (c: ClienteSupabase, d: { lunes: string }) => mesa.leerMesaSemana(c, d),
  mesDeLaMesa: (c: ClienteSupabase, d: { mes: string }) => mesa.leerMesaMes(c, d),
  cirugiasDeLaMesa: (c: ClienteSupabase, d: { lunes: string }) => mesa.leerCirugiasMesa(c, d),
  bandejaDeLaMesa: (c: ClienteSupabase) => mesa.leerBandejaMesa(c),
  presentesDeLaMesa: (c: ClienteSupabase, d: { cicloId: string }) => mesa.leerPresentesMesa(c, d),
  actaDeLaMesa: (c: ClienteSupabase, d: { cicloId: string }) => mesa.leerActaMesa(c, d),
  avisosDeLaMesa: (c: ClienteSupabase) => leerAvisosMesa(c),
  compromisosDeLaJunta: (c: ClienteSupabase) => leerCompromisosJunta(c),
  oficialDeLaMesa: (c: ClienteSupabase, d: { semana?: string }) =>
    leerOficial(c, { semana: d?.semana }),
  oficialConCursor: (c: ClienteSupabase) => leerConCursor(c, () => leerOficial(c)),
  configuracionDeLaMesa: async (c: ClienteSupabase) => {
    const [config, salas] = await Promise.all([mesa.leerConfiguracionMesa(c), leerSalasMesa(c)]);
    return { config, salas };
  },
};

export type LecturasAparte = typeof LECTURAS_APARTE;
export type NombreDeLectura = keyof LecturasAparte;

export const esLecturaAparte = (nombre: string): nombre is NombreDeLectura =>
  Object.hasOwn(LECTURAS_APARTE, nombre);
