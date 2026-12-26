/** Donadores y protocolo de una cirugía que otra persona ya cambió (1461): qué se vio y cómo se dice. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import type { ProtocoloMesa } from "./tipos";

type Requisitos = { vpo?: boolean; vpa?: boolean; labs?: boolean; donadores?: number };

/** Cómo se veía, solo lo que se toca. Sin contestar es «no», como en la base. */
export const vistoAlPalomear = (p: ProtocoloMesa, cambio: Requisitos): Visto<Requisitos> =>
  congelar<Requisitos>(
    Object.fromEntries(Object.keys(cambio).map((k) => [k, p[k as keyof Requisitos] ?? false])),
  );

const donadores = (n: unknown) =>
  n === 0 ? "Sin donadores" : n === 1 ? "1 donador" : `${String(n)} donadores`;
const enFrase = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Una palomita solo tiene dos valores: si otra persona la cambió, ya quedó como se quería. Chocan los donadores. */
export function textosDeRequisito(c: DatoCambiado, mio: Requisitos, visto: Requisitos) {
  const [ahora, tuyo] = [donadores(c.ahora), donadores(mio.donadores)];
  return {
    titulo: "Los donadores ya cambiaron",
    ahora,
    tuyo,
    alAbrir: `Al abrir decía ${enFrase(donadores(visto.donadores))}`,
    textoDejar: `Dejar ${enFrase(ahora)}`,
    textoPoner: `Poner ${enFrase(tuyo)}`,
  };
}
