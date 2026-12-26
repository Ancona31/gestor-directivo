/** Un festivo que otra persona ya cambió (1465): cómo se veía ese día y cómo se dice. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { fechaLarga, mayuscula } from "./dia";

export interface FestivoVisto {
  festivo: { cambio: "agregado" | "quitado"; nombre?: string } | null;
}
type CambioDeFestivo = {
  fecha: string;
  nombre: string;
  cambio: "agregado" | "quitado";
  anulado: boolean;
};

/** El cambio vigente de ese día, como se veía; null: como viene de fábrica. */
export function vistoDelFestivo(
  cambios: readonly CambioDeFestivo[],
  fecha: string,
): Visto<FestivoVisto> {
  const c = cambios.find((x) => x.fecha === fecha && !x.anulado);
  return congelar<FestivoVisto>({
    festivo: !c
      ? null
      : c.cambio === "quitado"
        ? { cambio: "quitado" }
        : { cambio: "agregado", nombre: c.nombre },
  });
}

const textoFestivo = (v: unknown): string => {
  const f = v as FestivoVisto["festivo"];
  if (!f) return "Como viene de fábrica";
  return f.cambio === "quitado" ? "No es festivo" : `Festivo: ${f.nombre ?? ""}`;
};

export const textosDeFestivo = (
  c: DatoCambiado,
  mio: FestivoVisto["festivo"],
  visto: FestivoVisto,
  fecha: string,
) => ({
  titulo: "Ese día ya cambió",
  ahora: textoFestivo(c.ahora),
  tuyo: textoFestivo(mio),
  alAbrir: visto.festivo ? `Al abrir decía ${textoFestivo(visto.festivo)}` : undefined,
  textoDejar: "Dejar lo de ahora",
  textoPoner: "Poner lo mío",
  descripcion: mayuscula(fechaLarga(fecha)),
});
