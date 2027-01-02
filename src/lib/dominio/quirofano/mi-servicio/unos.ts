/**
 * Lo que se ve en «Mi servicio» más lo leído de unos cuantos (`app.ms_renglones`, 1579): puro. El resultado es lo
 * mismo que volver a leer todo; que así sea lo comprueba la prueba 1579 de la base. null: no alcanza (cambió
 * el día, las salas, las reglas o la junta, o falta alguien): hay que leer completo.
 */
import { compararPisoSugerido, conAcomodo } from "./cola";
import type { ColaMs, ItemColaMs, LecturaMiServicio } from "./tipos";

/** La semana y lo que depende de sus operadas (`SemanaMs` en la capa de datos). */
export interface SemanaVista {
  lectura: LecturaMiServicio;
  /** cirugia_id de cada una. */
  hojasImpresas: string[];
  sinComoSale: string[];
  sinIngresar: string[];
}

export interface LeidoDeUnos {
  hoy: string;
  /** A quiénes se volvió a leer: todos los internamientos y las cirugías de cada paciente. */
  ids: string[];
  /** Solo los renglones de ellos. Quien está en `ids` y no viene aquí ya salió de la cola. */
  cola: ColaMs;
  /** Todas las de consulta externa y todas las suspendidas, en su orden. */
  orden: { externa: string[]; suspendidas: string[] };
  /** Las horas del reloj de cada internado que lo lleva. */
  relojes: Record<string, number>;
  /** Solo los días donde salen, seguidos; null si no salen en la semana. */
  semana: SemanaVista | null;
}

function unirCola(cola: ColaMs, r: LeidoDeUnos): ColaMs | null {
  const suyos = new Set(r.ids);
  const juntos = (k: keyof ColaMs) => [
    ...cola[k].filter((i) => !suyos.has(i.ref.id)),
    ...r.cola[k],
  ];
  const ordenados = (k: "externa" | "suspendidas"): ItemColaMs[] | null => {
    const por = new Map(juntos(k).map((i) => [i.ref.id, i]));
    const lista = r.orden[k].flatMap((id) => por.get(id) ?? []);
    return lista.length === r.orden[k].length && lista.length === por.size ? lista : null;
  };
  const externa = ordenados("externa");
  const suspendidas = ordenados("suspendidas");
  if (!externa || !suspendidas) return null;
  return {
    piso: conAcomodo(
      juntos("piso")
        .map((i) => ({ ...i, relojHoras: r.relojes[i.ref.id] ?? null }))
        .sort(compararPisoSugerido),
    ),
    externa: conAcomodo(externa),
    suspendidas,
  };
}

/** Lo de toda la semana: si cambió algo de esto, no basta con unos días. */
const ENCABEZADO = [
  "lunes",
  "hoy",
  "zona",
  "servicio",
  "reglas",
  "salas",
  "faseJunta",
  "ciclos",
  "puedeProgramar",
] as const satisfies readonly (keyof LecturaMiServicio)[];

/** Las cirugías que se ven esos días, también las que no se hicieron. */
const cirugiasDe = (l: LecturaMiServicio, toca: (fecha: string) => boolean) =>
  [
    ...l.turnos
      .filter((t) => toca(t.fecha))
      .flatMap((t) => [...t.espacios.map((e) => e.cirugia), ...(t.noRealizadas ?? [])]),
    ...(l.fueraDeTurno ?? []).filter((c) => toca(c.fecha)),
  ].flatMap((c) => (c ? [c.cirugiaId] : []));

function unirSemana(antes: SemanaVista, r: SemanaVista): SemanaVista | null {
  const [a, n] = [antes.lectura, r.lectura];
  if (ENCABEZADO.some((k) => JSON.stringify(a[k]) !== JSON.stringify(n[k]))) return null;
  const [desde, hasta] = [n.dias[0], n.dias.at(-1)!];
  const toca = (fecha: string) => fecha >= desde && fecha <= hasta;
  const porDia = <T extends { fecha: string }>(x: T[] = [], y: T[] = []): T[] => [
    ...x.filter((i) => i.fecha < desde),
    ...y,
    ...x.filter((i) => i.fecha > hasta),
  ];
  const porLlave = <T>(x: Record<string, T> = {}, y: Record<string, T> = {}) => ({
    ...Object.fromEntries(Object.entries(x).filter(([fecha]) => !toca(fecha))),
    ...y,
  });
  const deEsosDias = new Set(cirugiasDe(a, toca));
  const deCirugias = (k: "hojasImpresas" | "sinComoSale" | "sinIngresar") => [
    ...new Set([...antes[k].filter((id) => !deEsosDias.has(id)), ...r[k]]),
  ];
  return {
    lectura: {
      // `generadoEn` se queda: es de cuándo se leyó completa.
      ...a,
      turnos: porDia(a.turnos, n.turnos),
      franjaColegiada: porDia(a.franjaColegiada, n.franjaColegiada),
      fueraDeTurno: porDia(a.fueraDeTurno, n.fueraDeTurno),
      festivos: porLlave(a.festivos, n.festivos),
      publicados: porLlave(a.publicados, n.publicados),
      publicaciones: porLlave(a.publicaciones, n.publicaciones),
    },
    hojasImpresas: deCirugias("hojasImpresas"),
    sinComoSale: deCirugias("sinComoSale"),
    sinIngresar: deCirugias("sinIngresar"),
  };
}

export function unirLoDeUnos(
  visto: { cola: ColaMs; semana: SemanaVista },
  r: LeidoDeUnos,
): { cola: ColaMs; semana: SemanaVista } | null {
  if (r.hoy !== visto.semana.lectura.hoy) return null;
  const cola = unirCola(visto.cola, r);
  const semana = r.semana ? unirSemana(visto.semana, r.semana) : visto.semana;
  return cola && semana && { cola, semana };
}
