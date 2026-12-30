"use client";

import { useEffect, useRef, useState } from "react";
import { rutaDelVale, useImprimirVale } from "@/componentes/material";
import { useFuentesDeVale } from "../_material/ImprimirVale";
import { BotonesNoSalio } from "./formatos/HojaRecienImpresa";

/** Un vale de material recién impreso que no salió. */
export interface ValeQueNoSalio {
  estanciaId: string;
  paciente: string;
  /** La impresión que se quita (`MaterialGuardado.impresion`): esa y ninguna otra. */
  impresion: string;
  /** Vuelve a abrir la impresión; si no, solo la quita. */
  reabrir: boolean;
}

/**
 * «No se imprimió» y «Dejar sin imprimir» del vale, desde las listas de Piso. Lo hace la pieza de Material
 * (`useImprimirVale`): no reabre el pendiente, porque el material se cumple al elegirlo. Vive en
 * `ProveedorPiso`, como `PanelMaterial`: la lista se vuelve a leer con la impresión todavía abierta. Quien
 * la usa cambia su `key` en cada toque.
 */
export function ValeDelPiso({
  de,
  alCambiar,
}: {
  de: ValeQueNoSalio;
  /** Ya guardado: las listas se vuelven a leer. */
  alCambiar: () => void;
}) {
  const destino = { estanciaId: de.estanciaId };
  const vale = useImprimirVale({
    ruta: rutaDelVale(destino),
    paciente: de.paciente,
    fuentes: useFuentesDeVale(destino),
    alCambiar,
  });
  const hecho = useRef(false);
  useEffect(() => {
    if (hecho.current) return;
    hecho.current = true;
    if (de.reabrir) vale.noSeImprimio(de.impresion);
    else vale.dejarSinImprimir(de.impresion);
  }, [de, vale]);
  return vale.piezas;
}

/** Los dos botones del vale en un renglón. Al tocar uno se van: esa impresión ya se está quitando. */
export function BotonesDelVale({
  impresion,
  texto,
  alElegir,
}: {
  impresion: string;
  texto: string;
  alElegir: (reabrir: boolean) => void;
}) {
  const [tocada, setTocada] = useState<string | null>(null);
  if (tocada === impresion) return null;
  return (
    <span data-vale-no-salio="">
      <BotonesNoSalio
        texto={texto}
        dejar="Dejar sin imprimir"
        chicos
        alElegir={(reabrir) => {
          setTocada(impresion);
          alElegir(reabrir);
        }}
      />
    </span>
  );
}
