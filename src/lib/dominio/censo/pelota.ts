/**
 * Pelota a la vista (entrega 6 de docs/propuestas/flujo-valoraciones-preoperatorias.md): de un
 * paciente que espera cirugía, QUIÉN tiene la pelota, DESDE CUÁNDO y el texto para decirlo.
 *
 * Una sola función pura para todas las vistas (ficha, «Les falta algo» de Resumen de piso, tarjeta
 * del jefe, pase de visita y modo pendientes), con lo que el censo ya trae:
 *  - la VPO/VPA viva (`hilo` de su pendiente, 0462–0469): su pelota la calcula la base con sus
 *    tramos (`app.hilo_pelota`), sin depender de la hora del aparato;
 *  - lo demás del protocolo (laboratorios, ECG, tele de tórax…): sin pedir, la pelota es nuestra;
 *    pedido (solicitud impresa o entregada), es del estudio;
 *  - lo que detiene «Programar» y lo saca de Listos: piel o infección espera al paciente; «Otro»,
 *    a nosotros.
 * Si hay varias, gana la que pide actuar (jefatura, luego nosotros), y entre iguales la más vieja.
 * Nada de esto se guarda; no hay notificaciones nuevas.
 */
import { haceCuanto, duracionCorta } from "./antiguedad";
import type { FilaCenso, PendienteAbierto } from "./fila";
import { esDeSolicitud } from "./ciclo";
import { textoBasePendiente } from "./etiquetas";
import {
  listaEspera,
  minuscula,
  siglasValoracion,
  textoHilo,
  type NodoHilo,
  type PelotaHilo,
} from "./hilo";
import { servicioQueFalta, valoracionesQueFaltan } from "./motivos-protocolo";
import { PENDIENTES_PROTOCOLO } from "./siguiente-paso";

/** Orden de los grupos (el de la base, `app.hilo_pelota`): primero lo que pide actuar. */
export const ORDEN_PELOTA: readonly PelotaHilo[] = [
  "jefatura",
  "residente",
  "interconsultante",
  "estudio",
  "paciente",
];

/** El nombre del grupo, como en la maqueta («Cómo leer el hilo»). */
export const GRUPO_PELOTA: Record<PelotaHilo, string> = {
  residente: "Falta que pidamos",
  interconsultante: "Esperando interconsultante",
  estudio: "Esperando estudio",
  paciente: "Esperando al paciente",
  jefatura: "Decisión de jefatura",
};

/** Lo mínimo que la función lee de un paciente (FilaCenso lo cumple). */
export interface PacienteConPelota {
  pendientes: readonly Pick<
    PendienteAbierto,
    "id" | "tipo" | "descripcion" | "creado_en" | "nacio_en" | "solicitud" | "hilo"
  >[];
  programar?: Pick<NonNullable<FilaCenso["programar"]>, "detenciones"> | null;
  cirugia?: Pick<NonNullable<FilaCenso["cirugia"]>, "estado"> | null;
  /** Lo que la base dice que falta: la interconsulta que lo detiene también espera a alguien. */
  protocolo?: Pick<NonNullable<FilaCenso["protocolo"]>, "motivos"> | null;
}

export interface PelotaDelPaciente {
  pelota: PelotaHilo;
  /** «Falta que pidamos», «Esperando interconsultante»… */
  grupo: string;
  /** Quién la tiene, si es alguien en particular: «Cardiología», «Ecocardiograma». */
  quien: string | null;
  /** Desde cuándo la tiene (ISO); null si no se sabe. */
  desde: string | null;
  /** «Lo tiene Cardiología · 3 días» (la cabecera de la ficha). */
  texto: string;
  /** Qué es: «Solicitar revaloración a Medicina interna (VPO)», «Laboratorios prequirúrgicos». */
  detalle: string;
  /** Desde cuándo espera en total la valoración (su nacimiento), para «lleva 9 días en total». */
  totalDesde: string | null;
  /** De qué valoración es (null si no es del hilo). */
  tipo: "vpo" | "vpa" | null;
  /** El pendiente que hay que tocar (la madre, o el del protocolo). */
  pendienteId: string | null;
}

const rango = (p: PelotaHilo) => ORDEN_PELOTA.indexOf(p);

/** Más urgente primero; entre iguales, la más vieja. Sirve para ordenar pacientes (modo pendientes). */
export function compararPelotas(
  a: Pick<PelotaDelPaciente, "pelota" | "desde">,
  b: Pick<PelotaDelPaciente, "pelota" | "desde">,
): number {
  const r = rango(a.pelota) - rango(b.pelota);
  if (r) return r;
  const da = a.desde ? Date.parse(a.desde) : Number.POSITIVE_INFINITY;
  const db = b.desde ? Date.parse(b.desde) : Number.POSITIVE_INFINITY;
  return da === db ? 0 : da < db ? -1 : 1;
}

/** «Lo tiene Cardiología», «Esperando: ecocardiograma», «Nos toca», «Decide la jefatura». */
export function quienTieneLaPelota(p: Pick<PelotaDelPaciente, "pelota" | "quien">): string {
  switch (p.pelota) {
    case "interconsultante":
      return p.quien ? `Lo tiene ${p.quien}` : "Lo tiene el interconsultante";
    case "estudio":
      return p.quien ? `Esperando: ${minuscula(p.quien)}` : "Esperando el estudio";
    case "paciente":
      return "El paciente · debe mejorar";
    case "jefatura":
      return "Decide la jefatura";
    default:
      return "Nos toca";
  }
}

function deLaMadre(n: NodoHilo, ahora: string | Date): PelotaDelPaciente | null {
  const p = n.pelota;
  if (!p) return null;
  const quien = p.quien;
  const base = { pelota: p.pelota, quien, desde: p.desde };
  return {
    ...base,
    grupo: GRUPO_PELOTA[p.pelota],
    texto: textoConTiempo(base, ahora),
    detalle: detalleDeLaMadre(n),
    totalDesde: n.nacioEn,
    tipo: n.madreTipo,
    pendienteId: n.pendienteId,
  };
}

/** Lo que dice el renglón de la madre, según dónde va. */
function detalleDeLaMadre(n: NodoHilo): string {
  const sig = siglasValoracion(n.madreTipo);
  if (n.fase === "jefatura") return `${sig}: no es candidato a cirugía`;
  if (n.fase === "revisar") return `${sig} con ${n.quien}`;
  if (n.fase === "espera" && n.pelota?.pelota === "estudio" && n.pelota.quien)
    return `${minuscula(n.pelota.quien)}, para la ${sig}`;
  if (n.fase === "espera" && n.espera.length)
    return `${sig} en espera de: ${listaEspera(n.espera)}`;
  return textoHilo(n) ?? sig;
}

function textoConTiempo(
  p: Pick<PelotaDelPaciente, "pelota" | "quien" | "desde">,
  ahora: string | Date,
): string {
  const q = quienTieneLaPelota(p);
  return p.desde ? `${q} · ${duracionCorta(p.desde, ahora)}` : q;
}

/**
 * Quién tiene la pelota de un paciente que espera cirugía; null si nada espera (ya se operó, no
 * tiene nada del protocolo abierto ni algo que lo detenga). `ahora` es el instante de la lectura.
 */
export function pelotaDelPaciente(
  f: PacienteConPelota,
  ahora: string | Date,
): PelotaDelPaciente | null {
  if (f.cirugia?.estado === "realizada") return null;
  const cand: PelotaDelPaciente[] = [];
  for (const p of f.pendientes) {
    if (p.hilo?.madre) {
      const c = deLaMadre(p.hilo, ahora);
      if (c) cand.push(c);
      continue;
    }
    // Lo que cuelga del hilo ya cuenta en su madre.
    const valoracion = valoracionesQueFaltan(f).find((m) => m.pendiente_id === p.id);
    if (p.hilo || !(valoracion || PENDIENTES_PROTOCOLO.includes(p.tipo))) continue;
    const pedido = Boolean(p.solicitud) || p.tipo === "labs_tomados";
    const enEstudio = pedido && (esDeSolicitud(p.tipo) || p.tipo === "labs_tomados");
    const nombre = textoBasePendiente({ tipo: p.tipo, descripcion: p.descripcion });
    const base = {
      pelota: (!enEstudio
        ? "residente"
        : valoracion
          ? "interconsultante"
          : "estudio") as PelotaHilo,
      quien: !enEstudio ? null : valoracion ? servicioQueFalta(valoracion) : nombre,
      desde: (enEstudio ? p.solicitud?.desde : null) ?? p.nacio_en ?? p.creado_en,
    };
    cand.push({
      ...base,
      grupo: GRUPO_PELOTA[base.pelota],
      texto: textoConTiempo(base, ahora),
      detalle: textoBasePendiente(p),
      totalDesde: p.nacio_en ?? p.creado_en,
      tipo: null,
      pendienteId: p.id,
    });
  }
  for (const d of f.programar?.detenciones ?? []) {
    if (!d.bloquea) continue;
    const base = {
      pelota: (d.motivo === "piel_infeccion" ? "paciente" : "residente") as PelotaHilo,
      quien: null,
      desde: d.desde,
    };
    cand.push({
      ...base,
      grupo: GRUPO_PELOTA[base.pelota],
      texto: textoConTiempo(base, ahora),
      detalle:
        d.motivo === "piel_infeccion"
          ? `Piel o infección en el sitio${d.texto ? `: ${d.texto}` : ""}`
          : (d.texto ?? "Algo lo detiene"),
      totalDesde: d.desde,
      tipo: null,
      pendienteId: d.pendiente_id,
    });
  }
  if (!cand.length) return null;
  return [...cand].sort(compararPelotas)[0]!;
}

/** La línea corta para listas: «Lo tiene Cardiología · hace 3 días». */
export function lineaDePelota(p: PelotaDelPaciente, ahora: string | Date): string {
  const q = quienTieneLaPelota(p);
  return p.desde ? `${q} · ${haceCuanto(p.desde, ahora)}` : q;
}

/** «lleva 9 días en total» (solo si el total es más largo que el tramo actual). */
export function totalDePelota(p: PelotaDelPaciente, ahora: string | Date): string | null {
  if (!p.totalDesde || !p.desde || Date.parse(p.totalDesde) >= Date.parse(p.desde)) return null;
  return `lleva ${duracionCorta(p.totalDesde, ahora)} en total`;
}

/** Para la leyenda de grupos (texto de ayuda): qué entra en cada uno. */
export const AYUDA_PELOTA: Record<PelotaHilo, string> = {
  residente: "La pelota es nuestra: algo por pedir o la revaloración por mandar.",
  interconsultante: "Medicina interna, Anestesiología, Cardiología u otro servicio.",
  estudio: "Laboratorio, rayos X o gabinete ya pedidos.",
  paciente: "Debe mejorar. Se pregunta cada día.",
  jefatura: "No es candidato a cirugía, o algo que no se pudo y se le pasó al jefe.",
};
