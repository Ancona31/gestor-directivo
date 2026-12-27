import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  calendarioEnMas,
  quirofanoEnMas,
  RUTA_MODO_PENDIENTES,
  RUTA_MODO_UNO_POR_UNO,
} from "@/lib/navegacion/bloques";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { CerrarSesion } from "./CerrarSesion";
import { FilaEntrega } from "./FilaEntrega";

export const metadata: Metadata = { title: "Más" };

/**
 * "Más" del bloque Piso (cuarta pestaña del teléfono): Modo pendientes (residentes), Entrega de
 * guardia, Quirófano (quien no tiene selector de bloques), Mi cuenta (su acceso y el tema) y cerrar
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
  const calendario = calendarioEnMas(quien);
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
            {calendario ? (
              <FilaLista
                href={calendario.href}
                transicion="pestana"
                icono={calendario.icono}
                colorIcono={calendario.color}
                titulo={calendario.etiqueta}
                detalle="Guardias, cirugías, ausencias y eventos"
              />
            ) : null}
            {/* Mi cuenta (Configuración, entrega 2A): reúne «Mi acceso» y «Tema». */}
            <FilaLista
              href={RUTA_PARTE.cuenta}
              icono="persona"
              colorIcono="gris"
              titulo="Mi cuenta"
              detalle={
                quien.esJefe
                  ? "Tu PIN, tu tema y salir"
                  : quien.miAcceso
                    ? "Tu PIN, tus equipos y el tema"
                    : "Tema y salir"
              }
            />
            <CerrarSesion esJefe={quien.esJefe} />
          </Lista>
        </div>
      </Pantalla>
    </MarcoPiso>
  );
}
