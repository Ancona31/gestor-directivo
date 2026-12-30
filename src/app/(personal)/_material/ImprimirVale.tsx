"use client";

import type { ReactNode } from "react";
import { ImprimirVale as Pieza, rutaDelVale, type FuentesDeVale } from "@/componentes/material";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { Impresion } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambiosEnVivo } from "../_piso/EnVivo";
import { marcarValeImpreso, quitarValeImpreso, valeConOtraPersona } from "./acciones";

/** Lo que guarda la impresión de la solicitud de una cirugía o de un paciente. */
export const useFuentesDeVale = (destino: DestinoMaterial): FuentesDeVale => ({
  cambios: useCambiosEnVivo(),
  marcar: (clave, enElPapel) =>
    marcarValeImpreso(destino, clave, enElPapel).catch(siFallaLaAccion(SIN_CONEXION)),
  otraPersona: (enElPapel) =>
    valeConOtraPersona(destino, enElPapel).catch(siFallaLaAccion(SIN_CONEXION)),
  quitar: (clave) => quitarValeImpreso(clave).catch(siFallaLaAccion(SIN_CONEXION)),
});

/**
 * «Imprimir solicitud», ya conectado: abre la hoja, la anota como impresa y ofrece «No se imprimió» y
 * «Dejar sin imprimir» (105). `disparador`: el botón, sin manejador propio.
 */
export function ImprimirVale({
  destino,
  ...resto
}: {
  destino: DestinoMaterial;
  paciente: string;
  disparador: ReactNode;
  /** Ya guardado: cómo quedó lo impreso. null: hay que volver a leer el pedido. */
  alCambiar?: (i: Impresion | null) => void;
}) {
  return <Pieza {...resto} ruta={rutaDelVale(destino)} fuentes={useFuentesDeVale(destino)} />;
}
