import { notFound } from "next/navigation";

/**
 * Un embudo del paciente que no existe (dirección escrita a mano): no se encontró. Todos los
 * embudos que la app enlaza tienen ruta fija (p. ej. /censo/[estancia]/estado), que Next prefiere
 * a esta. Sin «Próximamente»: Piso no anuncia pantallas que no existen (decisión del 1 dic).
 */
export default function PaginaEmbudo() {
  notFound();
}
