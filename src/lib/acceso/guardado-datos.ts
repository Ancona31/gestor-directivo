/**
 * Varios datos en un mismo formulario con la regla «esto es lo que vi» (guardado.ts): cómo se escriben en la tarjeta de
 * choque y qué vio la persona en cada uno. En la base, 1428 a 1431. Puro.
 */
import { telefonoLegible } from "@/lib/acceso/mensaje-codigo";
import type { GrupoColegiada } from "@/lib/acceso/colegiada";
import type { EmpresaProveedora } from "@/lib/acceso/proveedor";
import type { Choque } from "@/lib/dominio/guardado";
import type { TipoHospital } from "@/lib/dominio/tipo-hospital";

export type DatosDeColegiadaVistos = {
  nombre: string;
  grupo: GrupoColegiada;
  servicio_origen: string | null;
};
export type DatosDeProveedorVistos = {
  nombre: string;
  empresa: { nombre: string; referencia: string | null };
};
/** El teléfono completo como se leyó al abrir, o null si no había. */
export type TelefonoVisto = { telefono: string | null };
/** `espera`: la espera de cama ajustada a mano, o null si es la del tipo; sin ella no se compara. */
export type TipoHospitalVisto = { tipo: TipoHospital | null; espera?: number | null };

/** Cómo se llama cada dato: suelto («Nombre») y en el título de la tarjeta («El nombre ya cambió»). */
export type NombresDeDatos = Record<string, { nombre: string; cambio: string }>;

/** Lo que hay ahora de cada dato que chocó. */
export function loDeAhora(choque: Choque): Record<string, unknown> {
  return choque.tipo === "egresado"
    ? {}
    : Object.fromEntries(choque.datos.map((d) => [d.dato, d.ahora]));
}

/**
 * Los textos de la tarjeta. Con un solo dato se escribe tal cual; con varios, cada valor dice cuál
 * es. `mio` y `visto` son los formularios enteros, con los nombres de la base.
 */
export function textosDelChoque(
  choque: Choque,
  p: {
    nombres: NombresDeDatos;
    escribir: (dato: string, valor: unknown) => string;
    mio: Readonly<Record<string, unknown>>;
    visto: Readonly<Record<string, unknown>>;
  },
): {
  titulo: string;
  escribir: (dato: string, valor: unknown) => string;
  tuyo: string;
  alAbrir?: string;
  textoDejar: string;
  textoPoner: string;
} {
  const datos = Object.keys(loDeAhora(choque));
  const varios = datos.length > 1;
  const escribir = (dato: string, valor: unknown) => {
    const texto = p.escribir(dato, valor);
    return varios ? `${p.nombres[dato]?.nombre ?? dato}: ${texto || "Sin dato"}` : texto;
  };
  const antes = varios || !datos.length ? null : p.escribir(datos[0], p.visto[datos[0]]);
  return {
    titulo: varios ? "Estos datos ya cambiaron" : (p.nombres[datos[0]]?.cambio ?? "Ya cambió"),
    escribir,
    tuyo: datos.map((d) => escribir(d, p.mio[d])).join("\n"),
    ...(antes === null
      ? {}
      : { alAbrir: antes ? `Al abrir decía «${antes}»` : "Al abrir estaba vacío" }),
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
  };
}

export const escribirTexto = (valor: unknown): string => (typeof valor === "string" ? valor : "");

/** «Implantes del Sur», y si la cuenta está ligada con otra de Material, también cuál. */
export function escribirEmpresa(valor: unknown, empresas: readonly EmpresaProveedora[]): string {
  if (!valor || typeof valor !== "object" || !("nombre" in valor)) return "";
  const nombre = escribirTexto(valor.nombre);
  const referencia = "referencia" in valor ? valor.referencia : null;
  const ligada = referencia ? empresas.find((e) => e.referencia === referencia)?.nombre : null;
  return ligada && ligada !== nombre ? `${nombre} (ligada a ${ligada})` : nombre;
}

export const escribirTelefono = (valor: unknown): string =>
  typeof valor === "string" && valor ? telefonoLegible(valor) : "Sin teléfono";
