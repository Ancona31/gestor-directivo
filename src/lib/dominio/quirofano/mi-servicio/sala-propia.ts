/**
 * La regla única de sala propia (miservicio-decisiones §2). Espejo de `app.sala_propia_de` (1201).
 *   propia_de(sala) = el único servicio de sus chips «Servicios que pueden usarla» (lista de uno);
 *   null («Todos» o dos o más) = sala de la colegiada.
 */
export interface ChipsSala {
  admite: "todos" | "lista";
  /** Los servicios del hospital de la lista (vivos). */
  permitidos: readonly string[];
}

export function propiaDe(sala: ChipsSala): string | null {
  if (sala.admite !== "lista") return null;
  const unicos = [...new Set(sala.permitidos)];
  return unicos.length === 1 ? unicos[0] : null;
}

export const esPropia = (sala: ChipsSala, servicioHospitalId: string): boolean =>
  propiaDe(sala) === servicioHospitalId;

/** La etiqueta llana bajo los chips (configuración, §11). */
export function etiquetaSala(sala: ChipsSala, abreviaturaDe: (id: string) => string): string {
  const propia = propiaDe(sala);
  return propia
    ? `Sala propia de ${abreviaturaDe(propia)}: se programa directo en Mi servicio`
    : "Sala de la colegiada: se reparte en la mesa";
}
