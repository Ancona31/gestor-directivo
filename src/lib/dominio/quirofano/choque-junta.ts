/** Las juntas de la semana que otra persona ya cambió (1468): cómo se veían y cómo se dicen. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { cuando, nombreDiaIso, textoApertura, textoRango, type Junta } from "./ciclo";
import { mayuscula } from "./dia";

/** Con los nombres que usa la base (app.colegiada_junta_vista). */
export interface JuntaVista {
  dia: number;
  hora: string;
  rango: number[];
  /** Un solo dato: cuándo abre la carga. */
  apertura: { tipo: Junta["apertura"]; dia: number | null; hora: string | null };
  limite_hora: string;
}
type DatosDeJunta = Pick<
  Junta,
  "dia" | "hora" | "rango" | "apertura" | "aperturaDia" | "aperturaHora" | "limiteHora"
>;

export const vistaDeJunta = (j: DatosDeJunta): JuntaVista => ({
  dia: j.dia,
  hora: j.hora,
  rango: j.rango,
  apertura: { tipo: j.apertura, dia: j.aperturaDia, hora: j.aperturaHora },
  limite_hora: j.limiteHora,
});

const DATO: Record<keyof DatosDeJunta, keyof JuntaVista> = {
  dia: "dia",
  hora: "hora",
  rango: "rango",
  apertura: "apertura",
  aperturaDia: "apertura",
  aperturaHora: "apertura",
  limiteHora: "limite_hora",
};

/** Solo lo que se toca, como se veía. */
export function vistoDeJunta(j: DatosDeJunta, cambios: Partial<DatosDeJunta>) {
  const v = vistaDeJunta(j);
  return congelar<Partial<JuntaVista>>(
    Object.fromEntries(
      Object.keys(cambios).map((k) => {
        const d = DATO[k as keyof DatosDeJunta];
        return [d, v[d]];
      }),
    ),
  );
}

const TITULO: Record<keyof JuntaVista, string> = {
  dia: "El día de la junta ya cambió",
  hora: "La hora de la junta ya cambió",
  rango: "Los días que reparte ya cambiaron",
  apertura: "La apertura de la carga ya cambió",
  limite_hora: "La hora límite ya cambió",
};

function escribir(dato: keyof JuntaVista, v: unknown): string {
  if (dato === "dia") return mayuscula(nombreDiaIso(Number(v)));
  if (dato === "rango") return textoRango(Array.isArray(v) ? v : []);
  if (dato === "apertura") {
    const a = v as JuntaVista["apertura"];
    return textoApertura({ apertura: a.tipo, aperturaDia: a.dia, aperturaHora: a.hora });
  }
  return typeof v === "string" ? v : "";
}

export function textosDeJunta(
  c: DatoCambiado,
  nueva: DatosDeJunta,
  visto: Visto<Partial<JuntaVista>>,
  descripcion: string,
) {
  const dato = c.dato as keyof JuntaVista;
  return {
    titulo: TITULO[dato],
    ahora: escribir(dato, c.ahora),
    tuyo: escribir(dato, vistaDeJunta(nueva)[dato]),
    alAbrir: `Al abrir decía ${escribir(dato, visto[dato])}`,
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    descripcion,
  };
}

/** Al quitar una junta que alguien corrigió: solo lo que ya no es como se veía. */
export function textosAlQuitarJunta(
  c: DatoCambiado,
  visto: Visto<{ junta: JuntaVista }>,
  descripcion: string,
) {
  const ahora = c.ahora as JuntaVista;
  const cambio = (Object.keys(TITULO) as (keyof JuntaVista)[]).filter(
    (k) => escribir(k, ahora[k]) !== escribir(k, visto.junta[k]),
  );
  const nombre: Record<keyof JuntaVista, string> = {
    dia: "Día",
    hora: "Hora",
    rango: "Reparte",
    apertura: "Carga",
    limite_hora: "Hora límite",
  };
  return {
    titulo: "Esa junta ya cambió",
    ahora: cambio.map((k) => `${nombre[k]}: ${escribir(k, ahora[k])}`).join("\n"),
    tuyo: "Quitar la junta",
    textoDejar: "Dejar la junta",
    textoPoner: "Quitarla",
    descripcion,
  };
}

/** Mover la junta de esta semana. */
export function textosAlMover(
  c: DatoCambiado,
  mio: string,
  visto: Visto<{ junta_en: string }>,
  zona: string,
  hoy: string,
) {
  const texto = (v: unknown) => cuando(String(v), zona, hoy);
  return {
    titulo: "La junta ya se movió",
    ahora: mayuscula(texto(c.ahora)),
    tuyo: mayuscula(texto(mio)),
    alAbrir: `Al abrir estaba ${texto(visto.junta_en)}`,
    textoDejar: "Dejar la de ahora",
    textoPoner: "Poner la mía",
  };
}
