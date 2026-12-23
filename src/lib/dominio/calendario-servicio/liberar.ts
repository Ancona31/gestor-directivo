/**
 * «Falta liberar la programación…» en «Pide tu decisión», solo para el jefe que modera la colegiada.
 *
 * Aquí no hay regla propia: la ventana, la hora de la unidad, los festivos, qué días van juntos y
 * quién modera los decide la base (`app.mesa_oficial`), y `situacionOficial` de Quirófano dice qué se
 * libera con el toque. Aquí solo se pone en palabras. Puro.
 */
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { diasEntre, fechaLarga, sumarDias } from "../quirofano/dia";
import { rangoDias, situacionOficial, type LecturaOficial } from "../quirofano/mesa/oficial";
import type { ItemDecision } from "./decision";

export interface PorLiberar {
  /** Hoy en la unidad, según la base. */
  hoy: string;
  /** Los días que se liberan con el toque, en orden. */
  dias: string[];
  /** Las cirugías que llevan (id de su programación). */
  programaciones: string[];
  /** Además falta la de hoy, que se libera con otro toque (no va en `dias`). */
  hoyAparte: boolean;
}

/** Lo que se libera con el toque en la pantalla de ese día, si tiene cirugías. */
function conElToque(l: LecturaOficial, dia: string) {
  const dias = situacionOficial(l, dia).porLiberar;
  const programaciones = l.dias
    .filter((d) => dias.includes(d.fecha))
    .flatMap((d) => d.filas.map((f) => f.programacionId));
  return programaciones.length ? { dias, programaciones } : null;
}

/**
 * Lo que falta liberar ya y tiene cirugías; si no, null. Primero lo que toca (desde las 14:00, lo que
 * sigue; en fin de semana o festivo, lo que se quedó sin liberar), como el aviso de la mesa; si de
 * eso no falta nada, la de hoy, que la base deja liberar todo el día. Un día hábil, la de hoy y lo que
 * sigue son dos toques: sale un solo renglón y `hoyAparte` lo dice.
 */
export function porLiberarOficial(l: LecturaOficial): PorLiberar | null {
  const toca = conElToque(l, l.dia);
  const deHoy = conElToque(l, l.hoy);
  const p = toca ?? deHoy;
  return p && { hoy: l.hoy, ...p, hoyAparte: Boolean(deHoy) && !p.dias.includes(l.hoy) };
}

const sinMes = (fecha: string) => fechaLarga(fecha).replace(/ de \S+$/, "");

/** «mañana», «hoy al lunes», «sábado al lunes», «domingo y el lunes», con su «de» o «del». */
function deLosDias(dias: readonly string[], hoy: string): string {
  const a = dias[0];
  const b = dias[dias.length - 1];
  const largo = diasEntre(a, b);
  const manana = sumarDias(hoy, 1);
  // En un puente de más de una semana el puro nombre del día no alcanza.
  const nombre = (f: string) => (largo > 6 ? fechaLarga(f) : fechaLarga(f).split(" ")[0]);
  if (a === b)
    return a === hoy ? "de hoy" : a === manana ? "de mañana" : `del ${fechaLarga(a).split(" ")[0]}`;
  const inicio = a === hoy ? "de hoy" : `del ${nombre(a)}`;
  if (dias.length === 2)
    return `${inicio} y ${a === hoy && b === manana ? "mañana" : `el ${nombre(b)}`}`;
  if (dias.length === largo + 1) return `${inicio} al ${nombre(b)}`;
  const enMedio = dias.slice(1, -1).map((f) => `, el ${nombre(f)}`);
  return `${inicio}${enMedio.join("")} y el ${nombre(b)}`;
}

export function rutaLiberar(dia: string): string {
  return `${RUTA_QUIROFANO_COLEGIADA}/oficial?dia=${dia}`;
}

/**
 * El renglón, con cuántas cirugías se liberan (las de todo el hospital) y cuántas del servicio llevan
 * material sin existencia (de los demás servicios el jefe no ve el material).
 */
export function decisionLiberar(
  p: PorLiberar | null,
  cirugias: readonly { id: string; material: { nombre: string; estado: string } | null }[],
): ItemDecision[] {
  if (!p) return [];
  const van = new Set(p.programaciones);
  const sin = cirugias.filter((c) => van.has(c.id) && c.material?.estado === "sin_existencia");
  const n = p.programaciones.length;
  return [
    {
      clave: `liberar:${p.dias[0]}`,
      tipo: "liberar",
      bloque: "quirofano",
      tono: "hoy",
      desde: null,
      cuando: p.dias.length === 1 ? sinMes(p.dias[0]) : rangoDias(p.dias),
      titulo: `Falta liberar la programación ${deLosDias(p.dias, p.hoy)}`,
      detalle: [
        `${n} ${n === 1 ? "cirugía" : "cirugías"}`,
        sin.length
          ? `${sin.length} de tu servicio con material sin existencia (${sin
              .map((c) => c.material!.nombre)
              .join(", ")})`
          : null,
        p.hoyAparte ? "la de hoy también falta y se libera aparte" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      accion: { texto: "Revisar y liberar", href: rutaLiberar(p.dias[0]) },
    },
  ];
}
