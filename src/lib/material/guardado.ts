/**
 * Cómo se dice en Material que otra persona ya cambió el mismo dato (1357). La regla y la tarjeta son
 * comunes (`@/lib/dominio/guardado`, `ChoqueDeGuardado`); aquí, los textos de proveedores y contratos.
 * Puro.
 */
import type { Choque } from "@/lib/dominio/guardado";
import type { Resultado } from "@/lib/datos/material/comun";
import { fechaCorta, formatoPesos } from "./contratos";

/** Aparta el choque del resultado: no es un error que se enseñe como tal, abre la tarjeta. */
export type ConChoque<T> = { choque: Choque } | { choque: null; valor: T };
export function apartarChoque<T>(
  r: Resultado<T>,
): { ok: true; valor: ConChoque<T> } | { ok: false; error: string } {
  if (r.ok) return { ok: true, valor: { choque: null, valor: r.valor } };
  return r.choque ? { ok: true, valor: { choque: r.choque } } : { ok: false, error: r.error };
}

/** Otra persona ya lo cambió y la base no dice qué (protección apagada): toca releer y pedir otra clave. */
export const esViejo = (r: Resultado<unknown>): boolean => !r.ok && r.viejo === true;

type Escribir = (dato: string, valor: unknown) => string;

export const NOMBRE_DE_DATO: Record<string, string> = {
  nombre: "El nombre",
  contacto: "La persona de contacto",
  telefono: "El teléfono",
  correo: "El correo",
  numero: "El número de contrato",
  anio: "El año",
  vigente_desde: "El inicio de la vigencia",
  vigente_hasta: "El fin de la vigencia",
  partida: "La partida",
  monto_minimo: "El monto mínimo",
  monto_maximo: "El monto máximo",
  precio: "El precio",
};

/** Un valor de la base como se lee en la tarjeta. */
export function escribirDato(dato: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "";
  if (/^(precio|monto_)/.test(dato) && typeof valor === "number") return formatoPesos(valor);
  if (dato.startsWith("vigente_")) return fechaCorta(String(valor));
  return String(valor);
}

export interface TextosDeChoque {
  titulo: string;
  tuyo: string;
  alAbrir?: string;
  textoDejar: string;
  textoPoner: string;
  escribir: Escribir;
}

/** Los textos de la tarjeta. Con varios datos a la vez, cada renglón dice cuál es. */
export function textosDeChoque(
  choque: Choque | null,
  mio: Readonly<Record<string, unknown>>,
  visto: Readonly<Record<string, unknown>>,
  escribir: Escribir = escribirDato,
): TextosDeChoque {
  const datos = choque && choque.tipo !== "egresado" ? choque.datos : [];
  const nombre = (d: string) => NOMBRE_DE_DATO[d] ?? "El dato";
  if (datos.length > 1) {
    // Al principio del renglón, sin artículo: «Teléfono: 999…».
    const rotulo = (d: string) => {
      const n = nombre(d).replace(/^(El|La) /, "");
      return n.charAt(0).toUpperCase() + n.slice(1);
    };
    const conRotulo: Escribir = (d, v) => `${rotulo(d)}: ${escribir(d, v) || "sin dato"}`;
    return {
      titulo: `Ya cambiaron ${datos.length} datos`,
      tuyo: datos.map((d) => conRotulo(d.dato, mio[d.dato])).join("\n"),
      textoDejar: "Dejar lo de ahora",
      textoPoner: "Poner lo mío",
      escribir: conRotulo,
    };
  }
  const d = datos[0];
  const ahora = d ? escribir(d.dato, d.ahora) : "";
  const tuyo = d ? escribir(d.dato, mio[d.dato]) : "";
  const abrio = d ? escribir(d.dato, visto[d.dato]) : "";
  // Un botón corto: lo largo ya se lee arriba.
  const boton = (verbo: string, v: string, si: string) =>
    v && v.length <= 24 ? `${verbo} ${v}` : si;
  return {
    titulo: `${nombre(d?.dato ?? "")} ya cambió`,
    tuyo,
    alAbrir: abrio ? `Al abrir decía ${abrio}` : "Al abrir estaba vacío",
    textoDejar: boton("Dejar", ahora, "Dejar lo de ahora"),
    textoPoner: boton("Poner", tuyo, "Poner lo mío"),
    escribir,
  };
}
