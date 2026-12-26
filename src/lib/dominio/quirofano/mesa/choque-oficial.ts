/** Anestesiólogo y procedencia que otra persona ya puso en la programación oficial (1362): cómo se dice. Puro. */
import type { DatoCambiado } from "@/lib/dominio/guardado";

const texto = (v: unknown) => (typeof v === "string" ? v : "");

export function textosDeAnestesiologo(
  c: DatoCambiado,
  mio: string,
  alAbrir: string | null,
  descripcion: string,
) {
  const ahora = texto(c.ahora);
  return {
    titulo: "El anestesiólogo ya cambió",
    ahora: ahora || "Sin anestesiólogo",
    tuyo: mio || "Sin anestesiólogo",
    alAbrir: `Al abrir decía ${alAbrir ?? "sin anestesiólogo"}`,
    textoDejar: ahora ? `Dejar ${ahora}` : "Dejar en blanco",
    textoPoner: mio ? `Poner ${mio}` : "Quitar anestesiólogo",
    descripcion,
  };
}

export function textosDeProcedencia(c: DatoCambiado, mia: string, paciente: string | null) {
  const ahora = texto(c.ahora);
  return {
    titulo: "La procedencia ya cambió",
    ahora: ahora || "Sin dato",
    tuyo: mia,
    textoDejar: ahora ? `Dejar ${ahora}` : "Dejar en blanco",
    textoPoner: `Poner ${mia}`,
    descripcion: paciente ?? undefined,
  };
}
