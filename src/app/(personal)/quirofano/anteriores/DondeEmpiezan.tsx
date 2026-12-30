import type { CopiaDeDia } from "@/lib/dominio/quirofano/copias";
import { fechaEnPalabras } from "@/lib/dominio/historial-censos";

/** Desde cuándo hay copias (`copias`: de la más nueva a la más vieja). */
export function DondeEmpiezan({ copias }: { copias: CopiaDeDia[] }) {
  const primera = copias.at(-1);
  if (!primera) return null;
  return (
    <p className="px-4 text-pie text-texto-secundario" data-copias-inicio={primera.fecha}>
      Las copias empiezan el {fechaEnPalabras(primera.fecha)}: los días anteriores no se guardaron.
    </p>
  );
}
