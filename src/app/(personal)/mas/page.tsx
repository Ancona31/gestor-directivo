import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { RUTA_MI_ACCESO, RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import {
  quirofanoEnMas,
  RUTA_MODO_PENDIENTES,
  RUTA_MODO_UNO_POR_UNO,
} from "@/lib/navegacion/bloques";
import { leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { CerrarSesion } from "./CerrarSesion";
import { FilaEntrega } from "./FilaEntrega";

export const metadata: Metadata = { title: "Más" };

/**
 * "Más" del bloque Piso (cuarta pestaña del teléfono): Modo pendientes (residentes), Entrega de
 * guardia, Quirófano (quien no tiene selector de bloques), Mi acceso (dispositivo propio) y cerrar
 * sesión. En escritorio lo de Piso ya está en la barra lateral.
 */
export default function PaginaMas() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/mas" quien={null}>
          <CargandoPiso titulo="Más" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  const quirofano = quirofanoEnMas(quien);
  return (
    <MarcoPiso activo="/mas" quien={quien}>
      <Pantalla titulo="Más">
        <div className="flex flex-col gap-8 pb-8">
          <Lista>
            {/* Pendientes: la misma lista para todos (p3). */}
            <FilaLista
              href={RUTA_MODO_PENDIENTES}
              icono="cheque"
              colorIcono="naranja"
              titulo="Pendientes"
              detalle="La lista del servicio, con lo de cada guardia"
            />
            {/* Modo pendientes «uno por uno»: solo residentes (Pieza 2). */}
            {quien.tipo === "residente" ? (
              <FilaLista
                href={RUTA_MODO_UNO_POR_UNO}
                icono="cheque"
                colorIcono="naranja"
                titulo="Modo pendientes"
                detalle="Argus te dice qué sigue y por qué"
              />
            ) : null}
            {/* Solo de las 05:00 a la hora de corte (ronda del 2 dic, punto 3). */}
            <FilaEntrega />
            {/* Quirófano: médicos y residentes no tienen selector de bloques (decisión 11 dic). */}
            {quirofano ? (
              <FilaLista
                href={quirofano.href}
                transicion="pestana"
                icono={quirofano.icono}
                colorIcono={quirofano.color}
                titulo={quirofano.etiqueta}
              />
            ) : null}
            {quien.miAcceso ? (
              <FilaLista
                href={RUTA_MI_ACCESO}
                icono="persona"
                colorIcono="gris"
                titulo="Mi acceso"
                detalle="PIN y este teléfono"
              />
            ) : null}
            <FilaLista
              href={RUTA_TEMA}
              icono="luna"
              colorIcono="indigo"
              titulo="Tema"
              detalle="Color del modo claro y claro u oscuro"
            />
            <CerrarSesion esJefe={quien.esJefe} />
          </Lista>
        </div>
      </Pantalla>
    </MarcoPiso>
  );
}
