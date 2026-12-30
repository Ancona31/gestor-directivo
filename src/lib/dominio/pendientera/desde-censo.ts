/**
 * Del renglón del censo (lo que ya lee todo el piso) a lo que necesita el modo. Una sola función
 * para el modo pendientes y para la tarjeta «Ahora» de Resumen de piso: las dos ven el mismo piso.
 */
import { formatoDelPrimerTiempo } from "../censo/ciclo";
import { pasoDe } from "../censo/hilo";
import { textoBasePendiente } from "../censo/etiquetas";
import { enLugarEspera, esperaPasaDelUmbral } from "../censo/espera";
import type { FilaCenso } from "../censo/fila";
import { valoracionesQueFaltan } from "../censo/motivos-protocolo";
import { camaAjena } from "../censo/reglas";
import { cirugiaPorCerrar, esPiezaDelProtocolo, type SiguientePaso } from "../censo/siguiente-paso";
import type { TipoPendiente } from "../censo/tipos";
import type { PacienteDelPiso, PendienteDelPiso } from "./tipos";

export type FilaParaModo = FilaCenso & { siguientePaso: SiguientePaso };

/** Estados del tramo prequirúrgico (antes de programar). */
const EN_PROTOCOLO: ReadonlySet<string> = new Set(["recien_ingresado", "listo_para_programar"]);
const POR_EGRESAR = new Set(["prealta", "listo_para_alta", "alta_demorada"]);

/** «labs_tomados» es el segundo tiempo de los prequirúrgicos: no cuenta dos veces. */
const mismaPieza = (t: TipoPendiente): TipoPendiente =>
  t === "labs_tomados" ? "labs_prequirurgicos" : t;

export function pendienteParaModo(x: FilaCenso["pendientes"][number]): PendienteDelPiso {
  return {
    id: x.id,
    tipo: x.tipo,
    texto: textoBasePendiente(x),
    descripcion: x.descripcion,
    nacioEn: x.nacio_en ?? x.creado_en,
    tiempo: pasoDe(x),
    // La interconsulta fuera de la unidad se pide con la 4-30-8 (u2): la hoja de su primer tiempo.
    formato: formatoDelPrimerTiempo(x),
    solicitud: x.solicitud
      ? {
          desde: x.solicitud.desde,
          por: x.solicitud.por
            ? {
                id: x.solicitud.por.id,
                nombre: x.solicitud.por.nombre,
                grado: x.solicitud.por.grado,
              }
            : null,
          impresa: x.solicitud.modo === "impresa",
        }
      : null,
    hilo: x.hilo ?? null,
    delJefe: Boolean(x.del_jefe),
    prioritario: Boolean(x.prioritario),
    ...((c) => (c ? { cirugiaPorCerrar: c } : {}))(cirugiaPorCerrar(x)),
  };
}

/**
 * Un paciente del censo para el modo. `umbralEsperaHoras` es el del servicio (el mismo de Resumen
 * de piso); `ahora`, la hora de la lectura.
 */
export function pacienteParaModo(
  p: FilaParaModo,
  umbralEsperaHoras: number,
  ahora: string,
): PacienteDelPiso {
  const enEspera = p.cama === null && Boolean(p.espera_cama);
  const operado = p.cirugia?.estado === "realizada";
  // Cada servicio que falta por valorar cuenta aparte (1507).
  const valoraciones = new Set(valoracionesQueFaltan(p).map((m) => m.pendiente_id));
  const piezas = new Set<string>(
    p.pendientes
      .filter((x) => esPiezaDelProtocolo(x.tipo, p.operado) || valoraciones.has(x.id))
      .map((x) => (valoraciones.has(x.id) ? x.id : mismaPieza(x.tipo))),
  );
  return {
    estanciaId: p.estancia_id,
    cama: p.cama,
    nombre: p.paciente.nombre,
    detalle:
      [
        p.paciente.edad ? `${p.paciente.edad} a` : null,
        p.diagnostico.texto ?? p.diagnostico.descripcion,
      ]
        .filter(Boolean)
        .join(" · ") || null,
    grave: p.grave,
    enEspera,
    lugarEspera: p.espera_cama ? enLugarEspera(p.espera_cama).replace(/^en /, "") : null,
    esperaDesde: p.espera_cama?.desde ?? null,
    esperaPasaUmbral: enEspera && esperaPasaDelUmbral(p.espera_cama, umbralEsperaHoras, ahora),
    fuera: Boolean(p.fuera),
    camaAjena: camaAjena(p),
    // Quirúrgico sin operar con piezas del protocolo abiertas: lo que le falta para estar listo.
    // El operado que vuelve a protocolo («Iniciar protocolo quirúrgico» para reintervenirlo, 0510)
    // también: está otra vez en el tramo prequirúrgico.
    noListo:
      (!operado || EN_PROTOCOLO.has(p.estado)) && p.requiere_protocolo !== false && piezas.size > 0,
    faltan: piezas.size,
    porEgresar: POR_EGRESAR.has(p.estado),
    operado,
    siguientePaso: p.siguientePaso,
    pendientes: p.pendientes.map((x) => ({
      ...pendienteParaModo(x),
      ...(valoraciones.has(x.id) ? { detieneProtocolo: true } : {}),
    })),
  };
}
