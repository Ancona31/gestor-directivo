/**
 * Cómo se dice en Material que otra persona ya cambió el mismo dato (1357). La regla y la tarjeta son
 * comunes (`@/lib/dominio/guardado`, `ChoqueDeGuardado`); aquí, los textos de proveedores y contratos.
 * Puro.
 */
import type { Choque } from "@/lib/dominio/guardado";
import type { Resultado } from "@/lib/datos/material/comun";
import { fechaCorta, formatoPesos } from "./contratos";
import {
  encendidos,
  nombreDeRenglon,
  renglonDeBaseDe,
  renglonDelDato,
  renglonesParaGuardar,
  type BorradorSistema,
  type RenglonDeBase,
} from "./sistemas";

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

/**
 * Lo que se dice al guardar, con «Deshacer» solo si se escribió algo. Regresa a lo que ese guardado reemplazó, según la
 * base en ese momento (no a lo que había al abrir la pantalla).
 */
export function conDeshacer<R, D>(
  mensaje: string,
  reemplazo: R | null,
  regresar: (reemplazo: R) => D,
): { mensaje: string; deshacer?: () => D } {
  return reemplazo === null ? { mensaje } : { mensaje, deshacer: () => regresar(reemplazo) };
}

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
  region: "La región",
  para: "Para qué se usa",
  nombre_corto: "El nombre corto",
  orden: "El orden",
  claves: "Lo que incluye",
  cie9: "El CIE-9",
};

/** Un valor de la base como se lee en la tarjeta. */
export function escribirDato(dato: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "";
  if (/^(precio|monto_)/.test(dato) && typeof valor === "number") return formatoPesos(valor);
  if (dato.startsWith("vigente_")) return fechaCorta(String(valor));
  if (Array.isArray(valor)) return valor.join(", ");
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
  nombre: (dato: string) => string = (d) => NOMBRE_DE_DATO[d] ?? "El dato",
): TextosDeChoque {
  const datos = choque && choque.tipo !== "egresado" ? choque.datos : [];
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

export type DosValores = "activo" | "en_contrato";
/** Los de lo que solo está o no está: alguien lo regresó mientras se repetía el guardado. */
export function textosDeDosValores(dato: DosValores, nuevo: boolean): TextosDeChoque {
  const [si, no] = dato === "activo" ? ["Activo", "Desactivado"] : ["En el contrato", "Quitada"];
  const botones = {
    activo: nuevo
      ? ["Alguien lo volvió a desactivar", "Dejarlo desactivado", "Reactivarlo"]
      : ["Alguien lo reactivó", "Dejarlo activo", "Desactivarlo"],
    en_contrato: nuevo
      ? ["Alguien la volvió a quitar", "Dejarla quitada", "Volver a ponerla"]
      : ["Alguien la volvió a poner", "Dejarla en el contrato", "Quitarla"],
  }[dato];
  return {
    titulo: botones[0],
    tuyo: nuevo ? si : no,
    textoDejar: botones[1],
    textoPoner: botones[2],
    escribir: (_, valor) => (valor === true ? si : no),
  };
}

/** Los de un sistema: por pieza se dice si viene puesta y su medida; por orden, los nombres. */
export function textosDeChoqueDeSistema(choque: Choque, b: BorradorSistema): TextosDeChoque {
  const nombres = new Map(
    b.renglones.map((r) => [
      r.tipo === "pieza" ? r.clave : r.juegoId,
      nombreDeRenglon({ ...r, ...(r.tipo === "pieza" ? { medida: null } : {}) }),
    ]),
  );
  const nombreDe = (r: RenglonDeBase) => {
    const base = r.tipo === "pieza" ? r.clave : r.juego_id;
    return nombres.get(base) ?? (r.tipo === "pieza" ? r.clave : "Un juego");
  };
  const escribir: Escribir = (dato, valor) => {
    if (dato === "orden")
      return (Array.isArray(valor) ? valor : [])
        .flatMap((x) => renglonDeBaseDe(x) ?? [])
        .map(nombreDe)
        .join(", ");
    if (!dato.startsWith("renglon:")) return escribirDato(dato, valor);
    const r = renglonDeBaseDe(valor);
    if (!r) return "No está en el sistema";
    return [r.tipo === "pieza" ? r.medida : null, r.opcional ? "Opcional" : "Viene puesta"]
      .filter(Boolean)
      .join(" · ");
  };
  const datos = choque.tipo === "egresado" ? [] : choque.datos.map((d) => d.dato);
  const mios = renglonesParaGuardar({ ...b, renglones: encendidos(b) });
  const de = (renglones: readonly RenglonDeBase[], resto: Record<string, unknown>) => ({
    ...resto,
    orden: renglones,
    ...Object.fromEntries(
      datos.filter((d) => d.startsWith("renglon:")).map((d) => [d, renglonDelDato(renglones, d)]),
    ),
  });
  const visto = de(b.visto?.renglones ?? [], { ...b.visto });
  const t = textosDeChoque(
    choque,
    de(mios, { nombre: b.nombre, region: b.region, para: b.para, cie9: b.cie9 }),
    visto,
    escribir,
    (d) => {
      if (!d.startsWith("renglon:")) return NOMBRE_DE_DATO[d] ?? "El dato";
      return nombres.get(d.slice("renglon:".length).split("|")[0]) ?? "Una pieza";
    },
  );
  // De una pieza o del orden, los botones no repiten el valor.
  if (datos.length !== 1 || !/^(renglon:|orden$)/.test(datos[0])) return t;
  return {
    ...t,
    alAbrir: `Al abrir: ${escribir(datos[0], (visto as Record<string, unknown>)[datos[0]])}`,
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
  };
}
