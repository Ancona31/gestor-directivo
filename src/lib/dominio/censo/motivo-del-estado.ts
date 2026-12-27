/**
 * El motivo del estado, en orden: quién y por qué (Ángel, 26 dic, pedido 99;
 * docs/especificacion/origen/estado-en-la-tarjeta.md).
 *
 * En la base es una sola frase («Por petición del médico de base: para impregnación…»). Aquí se
 * separa por los inicios que la app escribe; un texto que no se reconoce va entero, sin adivinar:
 * lo que alguien escribió nunca se parte ni se pierde. Puro, sin red.
 */
import { ETIQUETA_ESTADO } from "./etiquetas";
import { motivoManejoConjunto, type ManejoConjunto } from "./conjunto";

/** Los inicios que escribe la app antes de los dos puntos. */
const INICIOS =
  /^(Por petición del médico de base|Manejo conjunto con [^:\n]+|A cargo de [^:\n]+|Complicación posquirúrgica|Cirugía cancelada):\s+([\s\S]+)$/;

export interface MotivoDelEstado {
  /** «Por petición del médico de base»; null si el texto no trae un inicio conocido. */
  quien: string | null;
  /** El porqué, completo. */
  motivo: string | null;
}

const conMayuscula = (t: string) => t.charAt(0).toLocaleUpperCase("es") + t.slice(1);

export function partesDelMotivo(frase: string | null | undefined): MotivoDelEstado {
  const t = frase?.trim();
  if (!t) return { quien: null, motivo: null };
  // El chip ya dice «Prealta»: junto a él solo falta cuánto.
  if (t === "Prealta (24 h)") return { quien: null, motivo: "24 h" };
  const m = INICIOS.exec(t);
  return m ? { quien: m[1], motivo: conMayuscula(m[2]) } : { quien: null, motivo: conMayuscula(t) };
}

/**
 * La frase de quien espera la actualización de hoy: en manejo conjunto, con quién y por qué (manda
 * sobre el estado, como en `siguientePaso`); si no, el motivo de «En evolución».
 */
export function motivoPorActualizar(p: {
  manejo_conjunto?: Pick<ManejoConjunto, "servicio" | "motivo"> | null;
  estado_motivo?: string | null;
}): string | null {
  if (!p.manejo_conjunto) return p.estado_motivo?.trim() || null;
  const motivo = motivoManejoConjunto(p.manejo_conjunto);
  return `Manejo conjunto con ${p.manejo_conjunto.servicio}${motivo ? `: ${motivo}` : ""}`;
}

/**
 * Lo mismo desde el renglón de «Sin actualizar hoy» (Resumen de piso), que llega de la base como
 * «En evolución: motivo»: el chip ya dice el estado, así que se quita de la frase.
 */
export function motivoDelRenglon(texto: string | null | undefined): {
  enEvolucion: boolean;
  frase: string | null;
} {
  const t = texto?.trim() ?? "";
  const estado = ETIQUETA_ESTADO.en_evolucion;
  if (t === estado) return { enEvolucion: true, frase: null };
  if (t.startsWith(`${estado}: `)) return { enEvolucion: true, frase: t.slice(estado.length + 2) };
  return { enEvolucion: false, frase: t || null };
}
