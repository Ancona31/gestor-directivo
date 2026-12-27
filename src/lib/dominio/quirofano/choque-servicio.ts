/** Servicios del hospital y vigencias que otra persona ya cambió (1464): qué se vio y cómo se dice. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { PALETA_SERVICIOS } from "./colores";
import { NOMBRE_PUNTO, type VigenciasMeses } from "./vigencias";

/** Con los nombres que usa la base; solo lo que se toca. */
export interface ServicioVisto {
  nombre?: string;
  abreviatura?: string;
  color?: number;
  opera?: boolean;
  icono?: string | null;
  responde_compromisos?: boolean;
}

const TITULO: Record<string, string> = {
  nombre: "El nombre ya cambió",
  abreviatura: "Las siglas ya cambiaron",
  color: "El color ya cambió",
  icono: "El icono ya cambió",
};

export function textosDeServicio(
  c: DatoCambiado,
  mio: ServicioVisto,
  visto: ServicioVisto,
  servicio: string,
  /** El nombre del icono en el catálogo. */
  nombreIcono: (clave: string) => string = (x) => x,
) {
  const dato = c.dato as keyof ServicioVisto;
  const escribir = (v: unknown): string => {
    if (dato === "color") return PALETA_SERVICIOS[Number(v)]?.nombre ?? "Otro color";
    if (dato === "icono") return typeof v === "string" ? nombreIcono(v) : "Sin icono";
    if (dato === "opera") return v ? "Opera" : "Solo asiste";
    return String(v ?? "");
  };
  const [ahora, tuyo] = [escribir(c.ahora), escribir(mio[dato])];
  return {
    titulo: TITULO[dato] ?? "Ese dato ya cambió",
    ahora,
    tuyo,
    alAbrir: `Al abrir decía ${escribir(visto[dato])}`,
    textoDejar: dato === "nombre" ? "Dejar el de ahora" : `Dejar ${ahora}`,
    textoPoner: dato === "nombre" ? "Poner el mío" : `Poner ${tuyo}`,
    descripcion: servicio,
  };
}

/** Los servicios marcados, como se veían. */
export interface MarcadosVistos {
  marcados: string[];
}
export const vistoMarcados = (ids: readonly string[]): Visto<MarcadosVistos> =>
  congelar({ marcados: [...ids] });

/** Lo que se marcó o desmarcó y otra persona ya regresó (1478). */
export function textosDeMarcados(
  c: DatoCambiado,
  alAbrir: readonly string[],
  mio: readonly string[],
  nombreDe: (id: string) => string | undefined,
) {
  const ahora = Array.isArray(c.ahora) ? (c.ahora as string[]) : [];
  const puse = mio.filter((id) => !alAbrir.includes(id) && !ahora.includes(id));
  const quite = alAbrir.filter((id) => !mio.includes(id) && ahora.includes(id));
  const lineas = (con: readonly string[], sin: readonly string[]) =>
    [
      ...con.map((id) => `Con ${nombreDe(id) ?? "otro servicio"}`),
      ...sin.map((id) => `Sin ${nombreDe(id) ?? "otro servicio"}`),
    ].join("\n");
  return {
    titulo: "Los servicios del hospital ya cambiaron",
    ahora: lineas(quite, puse),
    tuyo: lineas(puse, quite),
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
  };
}
export const textosDeQuitarServicio = (servicio: string) => ({
  titulo: "Alguien lo volvió a agregar",
  ahora: "En tu hospital",
  tuyo: "Quitar el servicio",
  textoDejar: "Dejar el servicio",
  textoPoner: "Quitar el servicio",
  descripcion: servicio,
});

// ── Vigencias del protocolo ──
export type VigenciasVistas = Partial<VigenciasMeses & { espera: number }>;

const vigencia = (dato: string, n: unknown) =>
  dato === "espera"
    ? `${String(n)} ${n === 1 ? "día hábil" : "días hábiles"}`
    : `${String(n)} ${n === 1 ? "mes" : "meses"}`;

export function textosDeVigencia(c: DatoCambiado, mia: number, visto: VigenciasVistas) {
  const dato = c.dato as keyof VigenciasVistas;
  const [ahora, tuyo] = [vigencia(dato, c.ahora), vigencia(dato, mia)];
  return {
    titulo: dato === "espera" ? "La espera ya cambió" : "Esa vigencia ya cambió",
    ahora,
    tuyo,
    alAbrir: `Al abrir decía ${vigencia(dato, visto[dato])}`,
    textoDejar: `Dejar ${ahora}`,
    textoPoner: `Poner ${tuyo}`,
    descripcion: dato === "espera" ? "Semáforo de espera" : NOMBRE_PUNTO[dato],
  };
}
