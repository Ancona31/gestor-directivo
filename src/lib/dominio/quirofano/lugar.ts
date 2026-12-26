/**
 * El lugar de una cirugía sin pisar lo de otra persona (1472 y 1473), en «Mi servicio» y en la mesa: qué se vio, qué
 * contestó la base (qué reemplazó ese guardado y cómo quedó, para deshacerlo) y cómo se dice. Puro.
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { jornadaDe, rotuloTurno } from "./mesa/horario";
import { diaCorto } from "./mesa/textos";
import type { Turno } from "./mesa/tipos";

/** Como lo escribe la base. */
export interface LugarBd {
  sala_id: string;
  fecha: string;
  turno: Turno | null;
  espacio: number | null;
  turno_completo: boolean;
}
/** Como lo mandan las pantallas. */
export interface LugarPantalla {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo: boolean;
}

export interface LugarVisto {
  /** null: en la cola. */
  lugar: LugarBd | null;
  /** Si alguien la tomó desde entonces: acomodar otra en su turno la cambia de espacio sin tocarla. */
  colocada_en?: string | null;
}

/** `quedo`: cómo la dejó ese guardado; sirve entero como lo visto. */
export interface QuedoAsi extends LugarVisto {
  tiempo?: number;
  hora_fija?: string;
}
/** `antes`: lo que ese guardado reemplazó en la base; se le devuelve entero al deshacer. */
export interface Antes extends QuedoAsi {
  /** La suspensión que resolvió «Reprogramar». */
  suspension_id?: string;
}
export interface Reemplazo {
  /** false: ya estaba así; no hay nada que deshacer. */
  cambio: boolean;
  antes: Antes | null;
  quedo: QuedoAsi | null;
  /** La base compara con lo visto (el módulo está protegido). Solo lo dice la mesa. */
  protegido: boolean;
}

const objeto = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Sin respuesta de la base (o de una anterior a la 1472), se da por cambiado. */
export function leerReemplazo(d: unknown): Reemplazo {
  const x = objeto(d);
  const parte = (v: unknown) => {
    const o = objeto(v);
    return o && "lugar" in o ? o : null;
  };
  return {
    cambio: x?.cambio !== false,
    antes: parte(x?.antes) as Antes | null,
    quedo: parte(x?.quedo) as QuedoAsi | null,
    protegido: x?.protegido === true,
  };
}

type Colocada = {
  salaId: string;
  fecha: string;
  turno: Turno | null;
  espacio: number | null;
  turnoCompleto: boolean;
  colocadaEn?: string | null;
};

export const lugarBd = (
  l: LugarPantalla | (Omit<LugarPantalla, "completo"> & { completo?: boolean }),
): LugarBd => ({
  sala_id: l.salaId,
  fecha: l.fecha,
  turno: l.turno,
  espacio: l.completo ? 1 : l.espacio,
  turno_completo: l.completo === true,
});

/** El lugar de una cirugía como se ve en la pantalla. */
export const vistoDeLugar = (c: Colocada): Visto<LugarVisto> =>
  congelar<LugarVisto>({
    lugar: {
      sala_id: c.salaId,
      fecha: c.fecha,
      turno: c.turno,
      espacio: c.turnoCompleto ? 1 : c.espacio,
      turno_completo: c.turnoCompleto,
    },
    ...(c.colocadaEn ? { colocada_en: c.colocadaEn } : {}),
  });

/** La que se toma de la cola: sin lugar. */
export const EN_LA_COLA = congelar<LugarVisto>({ lugar: null });

/** Al deshacer: como la dejó ese guardado (o, si se perdió la respuesta, donde se puso). */
export const vistoAlDeshacer = (
  quedo: QuedoAsi | null | undefined,
  hacia: Parameters<typeof lugarBd>[0],
): Visto<LugarVisto> => congelar<LugarVisto>(quedo ?? { lugar: lugarBd(hacia) });

export const lugarPantalla = (l: LugarBd | null | undefined): LugarPantalla | null =>
  l && l.turno
    ? {
        salaId: l.sala_id,
        fecha: l.fecha,
        turno: l.turno,
        espacio: l.turno_completo ? 1 : (l.espacio ?? 1),
        completo: l.turno_completo,
      }
    : null;

/** Lo que hay ahora es un lugar (en el lote, la que está en la cola trae solo cuál es). */
export const tieneLugar = (l: unknown): l is LugarBd => typeof objeto(l)?.fecha === "string";

type Salas = (id: string) => string | undefined;

/** «Sala 1 · mar 5 · Vespertino · espacio 2», o «En la cola». */
export function textoLugar(l: unknown, sala: Salas): string {
  const x = objeto(l) as Partial<LugarBd> | null;
  if (!x?.fecha) return "En la cola";
  const donde = x.turno_completo
    ? "turno completo"
    : typeof x.espacio === "number"
      ? `espacio ${x.espacio}`
      : null;
  return [
    sala(String(x.sala_id)) ?? "Otra sala",
    diaCorto(x.fecha),
    x.turno ? rotuloTurno(x.turno, jornadaDe(x.fecha)) : null,
    donde,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** La tarjeta de una cirugía que otra persona ya cambió de lugar. `mio` null: se quería regresar a la cola. */
export function textosDeLugar(
  d: DatoCambiado,
  visto: Pick<LugarVisto, "lugar">,
  mio: LugarBd | null,
  sala: Salas,
  descripcion?: string,
) {
  const estabaEnCola = !visto.lugar;
  return {
    // Al repetir uno cuya respuesta se perdió puede estar en la cola aunque así se viera: la quitaron después.
    titulo: !tieneLugar(d.ahora)
      ? "Ya la regresaron a la cola"
      : estabaEnCola
        ? "Ya tiene lugar"
        : "Ya la cambiaron de lugar",
    ahora: textoLugar(d.ahora, sala),
    tuyo: mio ? textoLugar(mio, sala) : "Regresarla a la cola",
    alAbrir: `Al abrir estaba en ${estabaEnCola ? "la cola" : textoLugar(visto.lugar, sala)}`,
    textoDejar: "Dejar el de ahora",
    textoPoner: mio ? "Poner el mío" : "Regresarla a la cola",
    descripcion,
  };
}

export const textosDeTiempo = (
  d: DatoCambiado,
  visto: number,
  mio: number,
  texto: (min: number) => string,
  descripcion?: string,
) => ({
  titulo: "El tiempo de sala ya cambió",
  ahora: typeof d.ahora === "number" ? texto(d.ahora) : "",
  tuyo: texto(mio),
  alAbrir: `Al abrir decía ${texto(visto)}`,
  textoDejar: "Dejar el de ahora",
  textoPoner: "Poner el mío",
  descripcion,
});
