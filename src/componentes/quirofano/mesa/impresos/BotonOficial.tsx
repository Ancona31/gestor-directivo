"use client";

import { useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { estadoImpresion, type EstadoImpresion } from "@/lib/dominio/quirofano/mesa/oficial";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerOficialAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useLectura } from "../autorizar/usar-lectura";
import { VistaPreviaOficial } from "./VistaPreviaOficial";
import "./impresos.css";

export interface PropsBotonOficial {
  /** Lunes de la semana («AAAA-MM-DD»). */
  lunes: string;
  /**
   * boton: «Programación oficial» (barra o pie del panel) · tarjeta: con «Última impresión: … · N
   * cambios autorizados desde entonces» (panel del moderador fuera de la junta).
   */
  variante?: "boton" | "tarjeta";
  /** Texto del botón (p. ej. «Oficial» en el pie del paso 5). */
  texto?: string;
  /** Solo los moderadores la imprimen: para los demás no se pinta (la base lo vuelve a comprobar). */
  moderador?: boolean;
}

/**
 * Imprimir la programación oficial de la semana: abre la vista previa y, desde ella, el PDF. Solo
 * para moderadores (el servidor lo comprueba en la lectura y en la ruta del PDF).
 */
export function BotonOficial({
  lunes,
  variante = "boton",
  texto = "Programación oficial",
  moderador = true,
}: PropsBotonOficial) {
  const [abierta, setAbierta] = useState(false);
  const conTarjeta = variante === "tarjeta" && moderador;
  const [oficial, recargar] = useLectura(
    () => leerOficialAccion({ lunes }).catch(fallaDeAccionCallada),
    conTarjeta,
    lunes,
  );
  const estado: EstadoImpresion | null = oficial ? estadoImpresion(oficial) : null;

  if (!moderador) return null;
  return (
    <>
      {variante === "tarjeta" ? (
        <button
          type="button"
          className="mesa-tarjeta-oficial"
          onClick={() => setAbierta(true)}
          data-tarjeta-oficial=""
        >
          <Icono nombre="documento" tamano={20} className="mt-0.5 flex-none text-acento" />
          <span>
            <b className="text-cuerpo">Programación oficial</b>
            <span className="text-subencabezado text-texto-secundario">
              {estado
                ? estado.impresa
                  ? `${estado.titulo} · ${estado.detalle.toLowerCase()}`
                  : estado.titulo
                : "Ver e imprimir"}
            </span>
          </span>
          <Icono
            nombre="chevron-derecha"
            tamano={16}
            className="mt-1 flex-none text-texto-terciario"
          />
        </button>
      ) : (
        <Boton
          variante="gris"
          tamano="compacto"
          icono="documento"
          onClick={() => setAbierta(true)}
          data-boton-oficial=""
        >
          {texto}
        </Boton>
      )}
      <VistaPreviaOficial
        lunes={lunes}
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        alImprimir={recargar}
      />
    </>
  );
}
