/**
 * El material de osteosíntesis en Piso (Ángel, 23 dic): el pendiente se cumple ELIGIENDO el material en
 * su panel; imprimir la solicitud es opcional y no deja nada pendiente. Aquí, qué pendientes abren ese
 * panel y cómo se dice. El pedido, su estado y quién lo puede cambiar son de Material (la base). Puro.
 */
import { folioDeVale } from "@/lib/material/pedido";
import type { TipoPendiente } from "./tipos";

/** Un pendiente, con lo que hace falta para saber si abre el panel de material. */
export interface PendienteDeMaterial {
  tipo: TipoPendiente;
  descripcion?: string | null;
  /** Su primer tiempo ya cumplido, si lo tiene. */
  solicitud?: object | null;
}

/**
 * ¿Tocarlo abre el panel de material? Todo pendiente de material sin solicitud. El que ya la tiene es
 * de antes («Confirmar que llegó») y se cierra como siempre.
 */
export const abreMaterial = (p: Pick<PendienteDeMaterial, "tipo" | "solicitud">): boolean =>
  p.tipo === "material_osteosintesis" && !p.solicitud;

/**
 * Lo que se escribió en los pendientes de material abiertos, para enseñarlo («Se había pedido
 * escrito: …»). Un paciente tiene un solo pedido: si hay varios pendientes, van juntos. Nunca se
 * convierte en pieza.
 */
export function materialEscrito(pendientes: readonly PendienteDeMaterial[]): string | null {
  const textos = pendientes
    .filter(abreMaterial)
    .flatMap((p) => (p.descripcion?.trim() ? [p.descripcion.trim()] : []));
  return textos.length ? [...new Set(textos)].join(" · ") : null;
}

/** El segundo paso, solo con «Material no disponible» (0451, 1295) o en los de antes: ya se eligió. */
export const esperaQueLlegue = (p: Pick<PendienteDeMaterial, "tipo" | "solicitud">): boolean =>
  p.tipo === "material_osteosintesis" && !!p.solicitud;

/** Cómo se cierra ese segundo paso: la nota que queda y el botón de su hoja. */
export const YA_LLEGO_MATERIAL = "Ya llegó el material";

/** Con qué se cumplió un pendiente de material (`app.resultado_de_pendiente`, 1295). */
export interface MaterialGuardado {
  folio: number;
  impresoEn: string | null;
}

/** «Vale impreso · M-000005» o, si no se ha impreso, «Material guardado». */
export const textoMaterialGuardado = (m: MaterialGuardado): string =>
  m.impresoEn ? `Vale impreso · ${folioDeVale(m.folio)}` : "Material guardado";

/**
 * ¿La tarjeta del paciente lleva el bloque de material? Si hay un pendiente de material abierto o
 * cumplido, o si va para cirugía (ahí se elige o se dice que no requiere).
 */
export function llevaMaterial(o: {
  pendientes: readonly { tipo: TipoPendiente }[];
  hechos: readonly { tipo: TipoPendiente; estado: string }[];
  enProtocolo: boolean;
  operado: boolean;
}): boolean {
  return (
    o.pendientes.some((p) => p.tipo === "material_osteosintesis") ||
    o.hechos.some((p) => p.tipo === "material_osteosintesis" && p.estado === "resuelto") ||
    (o.enProtocolo && !o.operado)
  );
}
