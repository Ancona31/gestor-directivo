/** Los datos de una persona de la colegiada que otra ya cambió (1469): cómo se veían y cómo se dicen. Puro. */
import { congelar, type DatoCambiado } from "@/lib/dominio/guardado";
import { NOMBRE_PAPEL, type Papel, type PersonaColegiada } from "./colegiada-personas";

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

/** Solo lo que se toca, como se veía. */
export function vistoDePersona(p: PersonaColegiada, cambios: Cambios) {
  const v = vista(p);
  return congelar<Partial<PersonaVista>>(
    Object.fromEntries(
      Object.keys(cambios).map((k) => [enLaBase(k), v[enLaBase(k) as keyof PersonaVista]]),
    ),
  );
}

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
  const alAbrir = vista(p)[dato];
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
