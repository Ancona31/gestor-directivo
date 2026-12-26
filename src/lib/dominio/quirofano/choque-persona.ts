/** Los datos de una persona de la colegiada que otra ya cambió (1470): cómo se veían y cómo se dicen. Puro. */
import { congelar, type DatoCambiado } from "@/lib/dominio/guardado";
import {
  envioDe,
  NOMBRE_PAPEL,
  recibePorCorreo,
  recibePorTelegram,
  type Papel,
  type PersonaColegiada,
} from "./colegiada-personas";

/** Con los nombres que usa la base. */
export interface PersonaVista {
  nombre: string;
  papel: Papel;
  servicio_hospital_id: string | null;
  cargo: string | null;
  correo: string | null;
  telegram: string | null;
  envio: PersonaColegiada["envio"];
}
type Cambios = Partial<
  Pick<
    PersonaColegiada,
    "nombre" | "papel" | "servicioHospitalId" | "cargo" | "correo" | "telegram" | "envio"
  >
>;

const vista = (p: Required<Cambios>): PersonaVista => ({
  nombre: p.nombre,
  papel: p.papel,
  servicio_hospital_id: p.servicioHospitalId,
  cargo: p.cargo,
  correo: p.correo,
  telegram: p.telegram,
  envio: p.envio,
});
const enLaBase = (k: string) => (k === "servicioHospitalId" ? "servicio_hospital_id" : k);

/** Los que se escriben; los demás se eligen con un toque. */
export const ESCRITOS_PERSONA = ["nombre", "cargo", "correo", "telegram"] as const;
export type EscritoPersona = (typeof ESCRITOS_PERSONA)[number];

/**
 * Lo que se toca, como se veía, y los que se escriben, como se veían al empezar (`escritos`): si se deja un dato, se
 * guarda lo demás que esté escrito.
 */
export function vistoDePersona(
  p: PersonaColegiada,
  cambios: Cambios,
  escritos: Partial<Record<EscritoPersona, string>> = {},
) {
  const v = vista(p);
  return congelar<Partial<PersonaVista>>({
    ...Object.fromEntries(
      Object.keys(cambios).map((k) => [enLaBase(k), v[enLaBase(k) as keyof PersonaVista]]),
    ),
    ...Object.fromEntries(Object.entries(escritos).map(([k, x]) => [k, x || null])),
    ...(Object.keys(escritos).length ? { envio: v.envio } : {}),
  });
}

/**
 * Lo escrito, listo para guardarse, junto con lo que se tocó. Vaciar un correo o un usuario de Telegram también lo apaga
 * en el envío del enlace.
 */
export function cambiosDePersona<T extends Cambios>(
  p: PersonaColegiada,
  tocado: T,
  escrito: (k: EscritoPersona) => { texto: string; visto: string } | undefined,
  campos: readonly EscritoPersona[],
): T & Pick<Cambios, EscritoPersona | "envio"> {
  const d: Pick<Cambios, EscritoPersona | "envio"> = {};
  let envio = tocado.envio ?? p.envio;
  for (const k of campos) {
    const y = escrito(k);
    const v = y?.texto.replace(/\s+/g, " ").trim();
    if (v === undefined || v === y?.visto || (k === "nombre" && v.length < 3)) continue;
    if (k === "nombre") d.nombre = v;
    else d[k] = v || null;
    if (k === "correo" && !v) envio = envioDe(false, recibePorTelegram(envio));
    if (k === "telegram" && !v) envio = envioDe(recibePorCorreo(envio), false);
  }
  if (envio !== p.envio) d.envio = envio;
  return { ...tocado, ...d };
}

/** Lo que se tocó, sin el dato que se dejó como lo puso la otra persona. */
export const sinElTocado = <T extends Cambios>(tocado: T, dato: string): T =>
  Object.fromEntries(Object.entries(tocado).filter(([k]) => enLaBase(k) !== dato)) as T;

const TITULO: Partial<Record<keyof PersonaVista, string>> = {
  nombre: "El nombre ya cambió",
  papel: "El papel ya cambió",
  servicio_hospital_id: "El servicio ya cambió",
  cargo: "El cargo ya cambió",
  correo: "El correo ya cambió",
  telegram: "El usuario de Telegram ya cambió",
};

export function textosDePersona(
  c: DatoCambiado,
  p: PersonaColegiada,
  cambios: Cambios,
  visto: Partial<PersonaVista>,
  servicios: readonly { id: string; nombre: string }[],
) {
  const dato = c.dato as keyof PersonaVista;
  const escribir = (v: unknown) =>
    (dato === "papel"
      ? NOMBRE_PAPEL[v as Papel]
      : dato === "servicio_hospital_id"
        ? servicios.find((s) => s.id === v)?.nombre
        : typeof v === "string"
          ? v
          : "") || "Sin dato";
  const alAbrir = visto[dato];
  return {
    titulo: TITULO[dato] ?? "Ese dato ya cambió",
    ahora: escribir(c.ahora),
    tuyo: escribir(vista({ ...p, ...cambios })[dato]),
    alAbrir: alAbrir ? `Al abrir decía ${escribir(alAbrir)}` : "Al abrir no había nada",
    textoDejar: "Dejar el de ahora",
    textoPoner: "Poner el mío",
    descripcion: p.nombre,
  };
}
