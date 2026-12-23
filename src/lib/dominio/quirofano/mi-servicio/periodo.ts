/** Qué se ve en «Mi servicio» (vista y día) y qué días hay que tener a la vista de los cambios. */
import { diaSemana, esFecha, inicioDeMes, lunesDe, sumarDias, sumarMeses } from "../dia";

export type VistaMs = "dia" | "semana" | "mes";
export interface DestinoMs {
  vista: VistaMs;
  dia: string;
}
export interface RangoMs {
  desde: string;
  hasta: string;
}

const VISTAS: readonly VistaMs[] = ["dia", "semana", "mes"];

/**
 * Lo que pide la dirección (`?vista=&fecha=`). Sin fecha, la semana de hoy; el domingo, la siguiente.
 * La misma cuenta en el servidor y en la pantalla: así se sabe si una carga es la de esa dirección.
 */
export function destinoDe(
  vista: string | null | undefined,
  fecha: string | null | undefined,
  hoy: string,
): DestinoMs {
  return {
    vista: (VISTAS as readonly string[]).includes(vista ?? "") ? (vista as VistaMs) : "semana",
    dia: fecha && esFecha(fecha) ? fecha : diaSemana(hoy) === 0 ? sumarDias(hoy, 1) : hoy,
  };
}

/** Los días que pinta: el mes completo o la semana de ese día. */
export function rangoALaVista({ vista, dia }: DestinoMs): RangoMs {
  if (vista === "mes") {
    const desde = inicioDeMes(dia);
    return { desde, hasta: sumarDias(sumarMeses(desde, 1), -1) };
  }
  const desde = lunesDe(dia);
  return { desde, hasta: sumarDias(desde, 6) };
}

/** Lo más que acepta la huella de la base (`app.quirofano_version`). */
const MAXIMO = 62;
/**
 * El rango cuya huella se vigila: más ancho que lo que se ve, para pasar a las semanas vecinas (o al
 * mes siguiente, si cabe) sin volver a leerla. La huella siempre es ANTERIOR a lo que se lea después
 * dentro del rango: un cambio en medio, a lo más, pide una lectura de más.
 */
export function rangoDeHuella(d: DestinoMs): RangoMs {
  const desde = d.vista === "mes" ? lunesDe(inicioDeMes(d.dia)) : sumarDias(lunesDe(d.dia), -14);
  return { desde, hasta: sumarDias(desde, MAXIMO) };
}

export const cubre = (r: RangoMs, x: RangoMs) => r.desde <= x.desde && x.hasta <= r.hasta;
