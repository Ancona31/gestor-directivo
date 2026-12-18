/**
 * La tarjeta flotante del paciente (Ángel, 18 dic; maqueta aprobada «Tarjeta · propuesta B»): las
 * reglas puras que la pantalla usa.
 *
 *  - Pasar de paciente sin salir: la lista de donde se abrió (censo, pase, resumen) y en qué lugar
 *    va el paciente abierto.
 *  - Las placas: la radiografía de la lesión (fotos del pendiente `rx_lesion`) contra el control
 *    posquirúrgico (cada pendiente `rx_control` con foto es un estudio). Por omisión, el control
 *    más reciente.
 *  - Cómo se etiquetan y emparejan las fotos de un estudio: con el dato de vista (AP, lateral o
 *    corte) se empareja AP con AP y lateral con lateral; sin él (las fotos de siempre), «Foto 1 /
 *    Foto 2» por orden de subida, sin adivinar. Un corte de TAC o resonancia se pone junto a la
 *    radiografía de control.
 *  - La retícula pareja: cada bloque, en orden, a la columna más baja.
 * Sin pantalla, sin reloj, sin almacenamiento.
 */
import type { Adjunto, FotosDePendiente } from "./censo";

// ─── Pasar de paciente ──────────────────────────────────────────────────────

export interface PosicionEnLista {
  /** 0 = el primero. */
  indice: number;
  total: number;
  anterior: string | null;
  siguiente: string | null;
}

/**
 * La lista para pasar de paciente: la de la pantalla, sin repetidos y en su orden. Si el paciente
 * abierto ya no está en ella (otro filtro, recién egresado), va al principio: nunca se queda fuera
 * de su propia lista.
 */
export function listaDeNavegacion(ids: readonly string[], actual: string | null): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const id of ids) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    lista.push(id);
  }
  if (actual && !vistos.has(actual)) lista.unshift(actual);
  return lista;
}

/** Dónde va el paciente abierto y quiénes son sus vecinos (sin dar la vuelta en los extremos). */
export function posicionEnLista(ids: readonly string[], actual: string): PosicionEnLista {
  const indice = Math.max(0, ids.indexOf(actual));
  return {
    indice,
    total: ids.length,
    anterior: indice > 0 ? ids[indice - 1] : null,
    siguiente: indice < ids.length - 1 ? ids[indice + 1] : null,
  };
}

// ─── Las placas ─────────────────────────────────────────────────────────────

/**
 * Vista de una foto de estudio. El dato llega con `adjuntos.vista` (rama de fotos de estudios);
 * hasta entonces la lectura no lo trae y todas las fotos son «sin vista».
 */
export type VistaPlaca = "ap" | "lateral" | "corte";

export type FotoDeEstudio = Adjunto & { vista?: VistaPlaca | null };

export const ETIQUETA_VISTA: Readonly<Record<VistaPlaca, string>> = {
  ap: "AP",
  lateral: "Lateral",
  corte: "Corte",
};

const ORDEN_VISTA: readonly VistaPlaca[] = ["ap", "lateral", "corte"];

/** La vista marcada; sin marca, un TAC o una resonancia es un corte. Si no, sin vista. */
export function vistaDe(a: Pick<FotoDeEstudio, "vista" | "modalidad">): VistaPlaca | null {
  if (a.vista) return a.vista;
  if (a.modalidad === "tac" || a.modalidad === "rm") return "corte";
  return null;
}

const cuandoDe = (a: Pick<Adjunto, "subido_en" | "creado_en">) => a.subido_en ?? a.creado_en;
const porSubida = (a: FotoDeEstudio, b: FotoDeEstudio) => cuandoDe(a).localeCompare(cuandoDe(b));

export interface EstudioDeImagen {
  pendienteId: string;
  tipo: "rx_lesion" | "rx_control";
  /** La foto más reciente del estudio (ISO). */
  fecha: string;
  /** Vivas, por orden de subida (la primera, la más vieja). */
  fotos: FotoDeEstudio[];
}

export interface PlacasDelPaciente {
  /** El estudio de la lesión con fotos más reciente (null: sin foto). */
  lesion: EstudioDeImagen | null;
  /** Los controles con foto, del más viejo al más reciente. */
  controles: EstudioDeImagen[];
  /** El pendiente de la lesión donde se sube su foto (el de las fotos, o el más reciente). */
  pendienteLesion: string | null;
}

function estudio(f: FotosDePendiente): EstudioDeImagen | null {
  const fotos = (f.fotos as FotoDeEstudio[]).filter((a) => !a.anulado_en).sort(porSubida);
  if (!fotos.length) return null;
  return {
    pendienteId: f.pendiente_id,
    tipo: f.tipo as "rx_lesion" | "rx_control",
    fecha: cuandoDe(fotos[fotos.length - 1]),
    fotos,
  };
}

/** La lesión y los controles, de lo que lee `app.fotos_de_pendientes`. */
export function placasDelPaciente(lista: readonly FotosDePendiente[]): PlacasDelPaciente {
  const lesiones = lista.filter((f) => f.tipo === "rx_lesion");
  const conFoto = lesiones
    .map(estudio)
    .filter((e): e is EstudioDeImagen => e !== null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const lesion = conFoto.at(-1) ?? null;
  const masNuevo = [...lesiones].sort((a, b) => a.creado_en.localeCompare(b.creado_en)).at(-1);
  const controles = lista
    .filter((f) => f.tipo === "rx_control")
    .map(estudio)
    .filter((e): e is EstudioDeImagen => e !== null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return {
    lesion,
    controles,
    pendienteLesion: lesion?.pendienteId ?? masNuevo?.pendiente_id ?? null,
  };
}

/** Por omisión, el control más reciente (Ángel). -1 si no hay. */
export function controlPorOmision(controles: readonly EstudioDeImagen[]): number {
  return controles.length - 1;
}

/** El control elegido, si sigue existiendo; si no (se anuló, cambió de paciente), el de omisión. */
export function controlElegido(
  controles: readonly EstudioDeImagen[],
  elegido: string | null,
): EstudioDeImagen | null {
  return (
    controles.find((c) => c.pendienteId === elegido) ??
    controles[controlPorOmision(controles)] ??
    null
  );
}

/** Una pareja que se ve a la vez: la lesión y su control en la misma vista (o el mismo lugar). */
export interface OpcionPlaca {
  clave: string;
  /** «AP», «Lateral», «Corte», «Foto 2» (o «Foto» si es la única). */
  etiqueta: string;
  vista: VistaPlaca | null;
  lesion: FotoDeEstudio | null;
  control: FotoDeEstudio | null;
}

const ultimaCon = (fotos: readonly FotoDeEstudio[], v: VistaPlaca) =>
  [...fotos].reverse().find((a) => vistaDe(a) === v) ?? null;

/**
 * Las parejas que se pueden ver, en orden. Con vista: una por cada vista de la lesión (o del control,
 * si la lesión aún no tiene foto), AP con AP, lateral con lateral; el corte (TAC, resonancia) con la
 * radiografía de control (AP si la hay). Las fotos sin vista de un estudio que sí tiene vistas salen
 * al final como «Foto N». Sin ninguna vista: «Foto 1», «Foto 2»… por orden de subida, la N con la N
 * (o con la última, si de un lado hay menos).
 */
export function opcionesDePlaca(
  lesion: readonly FotoDeEstudio[],
  control: readonly FotoDeEstudio[],
): OpcionPlaca[] {
  const L = [...lesion].sort(porSubida);
  const C = [...control].sort(porSubida);
  const conVista = [...L, ...C].some((a) => vistaDe(a) !== null);
  if (!conVista) {
    const n = Math.max(L.length, C.length);
    return Array.from({ length: n }, (_, i) => ({
      clave: `foto-${i + 1}`,
      etiqueta: n === 1 ? "Foto" : `Foto ${i + 1}`,
      vista: null,
      lesion: L[i] ?? L.at(-1) ?? null,
      control: C[i] ?? C.at(-1) ?? null,
    }));
  }
  const base = L.length ? L : C;
  const vistas = ORDEN_VISTA.filter((v) => base.some((a) => vistaDe(a) === v));
  const sinVistaL = L.filter((a) => vistaDe(a) === null);
  const sinVistaC = C.filter((a) => vistaDe(a) === null);
  const opciones: OpcionPlaca[] = vistas.map((v) => {
    let ctl = ultimaCon(C, v);
    if (!ctl && v === "corte")
      ctl = ultimaCon(C, "ap") ?? ultimaCon(C, "lateral") ?? sinVistaC[0] ?? null;
    if (!ctl && v !== "corte") ctl = sinVistaC[0] ?? null;
    return {
      clave: v,
      etiqueta: ETIQUETA_VISTA[v],
      vista: v,
      lesion: ultimaCon(L, v),
      control: ctl,
    };
  });
  const sueltas = L.length ? sinVistaL : sinVistaC;
  sueltas.forEach((a, i) => {
    opciones.push({
      clave: `foto-${i + 1}`,
      etiqueta: `Foto ${i + 1}`,
      vista: null,
      lesion: L.length ? a : null,
      control: L.length ? (sinVistaC[i] ?? null) : a,
    });
  });
  return opciones;
}

/**
 * Una sola proyección es válida (no es error ni pendiente, Ángel): si la lesión tiene AP y no
 * lateral (o al revés), la tarjeta ofrece agregar la que falta. Sin vistas marcadas, nada.
 */
export function proyeccionQueFalta(lesion: readonly FotoDeEstudio[]): "ap" | "lateral" | null {
  const ap = lesion.some((a) => vistaDe(a) === "ap");
  const lat = lesion.some((a) => vistaDe(a) === "lateral");
  if (ap && !lat) return "lateral";
  if (lat && !ap) return "ap";
  return null;
}

/** Cómo se comparan: deslizador antes/después, lado a lado o alternar (maqueta). */
export type ModoComparar = "deslizador" | "lado" | "alternar";

// ─── La retícula pareja ─────────────────────────────────────────────────────

/** Columnas según el ancho de la retícula (maqueta: 3 desde 900 px, 2 desde 540). */
export function columnasPara(ancho: number): number {
  if (ancho >= 900) return 3;
  if (ancho >= 540) return 2;
  return 1;
}

export interface LugarEnReticula {
  columna: number;
  /** Distancia desde arriba (px). */
  arriba: number;
}

/**
 * Cada bloque, en su orden, a la columna más baja (la de más a la izquierda si empatan): sin
 * huecos y sin desordenar la lectura. Devuelve el lugar de cada uno y el alto total.
 */
export function repartirEnColumnas(
  alturas: readonly number[],
  columnas: number,
  hueco: number,
): { lugares: LugarEnReticula[]; alto: number } {
  const n = Math.max(1, Math.floor(columnas));
  const fondo = Array.from({ length: n }, () => 0);
  const ocupada = Array.from({ length: n }, () => false);
  const lugares = alturas.map((h) => {
    let c = 0;
    for (let i = 1; i < n; i++) if (fondo[i] < fondo[c] - 0.5) c = i;
    const arriba = ocupada[c] ? fondo[c] + hueco : 0;
    fondo[c] = arriba + Math.max(0, h);
    ocupada[c] = true;
    return { columna: c, arriba };
  });
  return { lugares, alto: Math.max(0, ...fondo) };
}
