/**
 * Las tareas del piso y sus puntos (docs/especificacion/pendientera-inteligente.md §3.3 y §3.4;
 * principio del servicio quirúrgico, docs/especificacion/origen/principio-del-servicio-quirurgico.md).
 *
 * Los puntos NUNCA se muestran: sirven para ordenar y para escoger el porqué (cada punto viene de una
 * «familia» con su frase). Sin horarios: el hospital todavía no tiene los suyos dictados
 * (`HorariosDelServicio`), así que ninguna tarea suma por «cierra a las 9». Sin reloj propio: la
 * antigüedad se mide contra el `ahora` de la lectura.
 */
import { cierreDe } from "../censo/ciclo";
import { PENDIENTES_PROTOCOLO } from "../censo/siguiente-paso";
import type { TipoPendiente } from "../censo/tipos";
import { claseDePendiente, FUERA_DEL_MODO, TIPOS_URGENTES } from "./clasificacion";
import type { Aporte, PacienteDelPiso, PendienteDelPiso, Tarea } from "./tipos";

/** Pesos de cada factor. Juntos en un lugar para leerlos de corrido y probarlos. */
export const PESOS = {
  urgente: 100,
  grave: 40,
  /** Lo último que le falta a un quirúrgico para estar listo para programar. */
  unico: 30,
  /** Le faltan dos: este es uno de los dos. */
  dos: 15,
  /** Protocolo de un quirúrgico al que le falta algo (cualquier pieza). */
  paraListo: 50,
  /** Sin esto no se puede pedir la valoración preoperatoria (labs, ECG, Rx antes de la VPO). */
  destraba: 20,
  /** El otro servicio ya contestó: toca pedir la revaloración (fase «revalorar» del hilo, 0462). */
  revaloracion: 40,
  /** Acerca un egreso (prealta, listo para alta, lo que decide la salida de un operado). */
  egreso: 45,
  /** Paso «Egresar» del paciente (libera cama ya). */
  egresar: 25,
  /** Espera cama en urgencias o recuperación: su protocolo no avanza ahí. */
  urgencias: 35,
  /** …y ya pasó el umbral de espera del servicio. */
  urgenciasUmbral: 15,
  /** La imprimió alguien que ya no está en el modo: el relevo es de quien siga. */
  relevo: 15,
  delJefe: 10,
  /** Un punto por cada 4 h abierto, con tope. */
  antiguedadCada4h: 1,
  antiguedadTope: 18,
  /** Pasa del umbral de alerta de pendientes del servicio. */
  alerta: 10,
  /** Solo espera el resultado: va después de lo que se hace ya (0401). */
  recabar: -40,
  /** Alguien más no pudo hace poco (motivo a la vista). */
  noPudoOtro: -30,
} as const;

/** Lo que sirve para destrabar la valoración preoperatoria. */
const DESTRABAN_VPO: readonly TipoPendiente[] = [
  "labs_prequirurgicos",
  "labs_tomados",
  "ecg",
  "rx_torax",
  "tomar_tsh",
];

/** Lo que decide la salida de un operado (Hb de control, estudio de control). */
const DECIDEN_SALIDA: readonly TipoPendiente[] = ["hb_posquirurgica", "rx_control"];

/** Contexto común a todas las tareas de una lectura. */
export interface ContextoPuntos {
  /** ms desde epoch de la lectura. */
  ahora: number;
  /** Umbral de alerta de pendientes del servicio (horas); null sin umbral. */
  alertaHoras: number | null;
  /** Ids de las personas con el modo abierto ahora (presencias). */
  activos: ReadonlySet<string>;
}

/** ¿Entra el pendiente al modo? (los prioritarios van aparte; «Programar» espera su fecha). */
export function entraAlModo(p: PendienteDelPiso): boolean {
  return !p.prioritario && !FUERA_DEL_MODO.includes(p.tipo);
}

/** Puntos de un pendiente de un paciente, con las familias que los aportan. */
export function puntosDe(
  p: PendienteDelPiso,
  pac: PacienteDelPiso,
  ctx: ContextoPuntos,
): { puntos: number; aportes: Aporte[] } {
  const aportes: Aporte[] = [];
  const suma = (familia: Aporte["familia"], factor: string, puntos: number) =>
    aportes.push({ familia, factor, puntos });

  if (TIPOS_URGENTES.includes(p.tipo)) suma("clinica", "urgente", PESOS.urgente);
  if (pac.grave) suma("clinica", "grave", PESOS.grave);

  const delProtocolo = PENDIENTES_PROTOCOLO.includes(p.tipo) || Boolean(p.detieneProtocolo);
  if (pac.noListo && delProtocolo) {
    suma("cirugia", "para_listo", PESOS.paraListo);
    if (pac.faltan === 1) suma("cirugia", "unico", PESOS.unico);
    else if (pac.faltan === 2) suma("cirugia", "dos", PESOS.dos);
  }
  if (
    DESTRABAN_VPO.includes(p.tipo) &&
    pac.pendientes.some((x) => x.tipo === "vpo" && x.id !== p.id)
  )
    suma("cirugia", "destraba", PESOS.destraba);
  if (p.hilo?.fase === "revalorar") suma("cirugia", "revaloracion", PESOS.revaloracion);

  if (pac.porEgresar || (pac.operado && DECIDEN_SALIDA.includes(p.tipo)))
    suma("camas", "egreso", PESOS.egreso);

  if (pac.enEspera) {
    suma("urgencias", "espera", PESOS.urgencias);
    if (pac.esperaPasaUmbral) suma("urgencias", "umbral", PESOS.urgenciasUmbral);
  }

  if (
    p.tiempo === "recabar" &&
    p.solicitud?.por &&
    ctx.activos.size > 0 &&
    !ctx.activos.has(p.solicitud.por.id)
  )
    suma("equipo", "relevo", PESOS.relevo);

  if (p.delJefe) suma("jefe", "del_jefe", PESOS.delJefe);

  const horas = Math.max(0, (ctx.ahora - Date.parse(p.nacioEn)) / 3_600_000);
  const antig = Math.min(PESOS.antiguedadTope, Math.floor(horas / 4) * PESOS.antiguedadCada4h);
  if (antig > 0) suma("antiguedad", "horas", antig);
  if (ctx.alertaHoras !== null && horas >= ctx.alertaHoras)
    suma("antiguedad", "alerta", PESOS.alerta);

  // Transfundir, en su segundo tiempo, ES la acción (no se espera nada).
  if (p.tiempo === "recabar" && cierreDe(p.tipo) !== "transfusion")
    suma("espera", "recabar", PESOS.recabar);

  return { puntos: aportes.reduce((s, a) => s + a.puntos, 0), aportes };
}

/** Pasos del paciente que no son pendientes pero el modo propone (egresar, marcar salida…). */
function pasosDe(pac: PacienteDelPiso): Tarea[] {
  const s = pac.siguientePaso;
  if (!s.accionable) return [];
  const paso = (accion: string, titulo: string, aportes: Aporte[]): Tarea => ({
    id: `paso:${pac.estanciaId}:${accion}`,
    pendiente: null,
    paciente: pac,
    titulo,
    clase: "paciente",
    lugar: "ambos",
    agrupa: "paciente",
    puntos: aportes.reduce((t, a) => t + a.puntos, 0),
    aportes,
  });
  const graves: Aporte[] = pac.grave
    ? [{ familia: "clinica", factor: "grave", puntos: PESOS.grave }]
    : [];
  switch (s.accion) {
    case "egresar":
      return [
        paso("egresar", "Egresar", [
          { familia: "camas", factor: "egreso", puntos: PESOS.egreso },
          { familia: "camas", factor: "egresar", puntos: PESOS.egresar },
          ...graves,
        ]),
      ];
    case "marcar_salida":
      return [
        paso("marcar_salida", "Marcar su salida de quirófano", [
          { familia: "camas", factor: "salida", puntos: PESOS.egresar },
          ...graves,
        ]),
      ];
    case "actualizar_hoy":
      return [
        paso("actualizar_hoy", "Actualización de hoy", [
          { familia: "equipo", factor: "actualizar", puntos: PESOS.delJefe },
          ...graves,
        ]),
      ];
    default:
      return [];
  }
}

/** Todas las tareas del piso, sin mirar quién las tiene (eso lo decide `disponibles`). */
export function tareasDelPiso(pacientes: readonly PacienteDelPiso[], ctx: ContextoPuntos): Tarea[] {
  const tareas: Tarea[] = [];
  for (const pac of pacientes) {
    for (const p of pac.pendientes) {
      if (!entraAlModo(p)) continue;
      const c = claseDePendiente(p);
      const { puntos, aportes } = puntosDe(p, pac, ctx);
      tareas.push({ id: p.id, pendiente: p, paciente: pac, ...c, puntos, aportes });
    }
    tareas.push(...pasosDe(pac));
  }
  return tareas;
}
