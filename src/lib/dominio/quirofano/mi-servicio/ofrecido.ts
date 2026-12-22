/**
 * «Ofrecer los espacios libres» de una sala propia (§8): cómo se ve un espacio libre de una sala
 * propia en la mesa según la fase de la colegiada.
 *   no           la sala no ofrece, o el espacio no está libre: celda con candado del dueño, sin «+».
 *   candado      ofrece, pero la junta no empieza: libre con candado («aparece con + al iniciar la junta»).
 *   moderador    junta abierta (en sesión o congelada): «+» solo para el moderador.
 *   extemporaneo después del cierre: el jefe aparta «por autorizar»; el moderador, directo.
 */
import type { FaseMesa } from "../mesa/tipos";

export type EstadoOfrecido = "no" | "candado" | "moderador" | "extemporaneo";

export function estadoOfrecido(
  sala: { ofreceLibres: boolean },
  fase: FaseMesa,
  libre: boolean,
): EstadoOfrecido {
  if (!sala.ofreceLibres || !libre) return "no";
  if (fase === "en_sesion" || fase === "congelada") return "moderador";
  if (fase === "cerrada") return "extemporaneo";
  return "candado";
}

export function textoOfrecido(estado: EstadoOfrecido, abreviatura: string): string {
  switch (estado) {
    case "candado":
      return `${abreviatura} lo ofrece: aparece con «+» al iniciar la junta`;
    case "moderador":
      return "Junta abierta: solo los moderadores programan o mueven aquí";
    case "extemporaneo":
      return `${abreviatura} lo ofrece: después del cierre queda por autorizar`;
    default:
      return `Sala propia de ${abreviatura}`;
  }
}
