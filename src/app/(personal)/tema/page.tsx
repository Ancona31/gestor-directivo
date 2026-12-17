import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { deFilaBase } from "@/lib/apariencia/apariencia";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { EditorTema } from "./EditorTema";

export const metadata: Metadata = { title: "Tema" };

/**
 * Tema de cada persona (0130): jefe, médicos de base y residentes. Pantalla empujada (con
 * "volver", sin pestañas), sobre el ambiente clínico: el fondo, sus resplandores, el vidrio del
 * botón de volver y las tarjetas cambian en vivo con cada toque, y cada muestra enseña la
 * interfaz en miniatura. Se llega desde Mi acceso (teléfono y computadora propios) y desde la
 * jefatura.
 */
export default function PaginaTema() {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-gutter pt-20">
            <Esqueleto forma="linea" etiqueta="Cargando Tema" className="w-1/3" />
            <Esqueleto forma="bloque" className="h-48 w-full" etiqueta="" />
          </div>
        }
      >
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente } = await capturaDeLaPeticion();
  const [quien, { data }] = await Promise.all([
    leerQuien(),
    cliente.schema("app").rpc("fn_mi_apariencia"),
  ]);
  const fila = data?.[0];
  const volver = quien.esJefe
    ? { href: RUTA_PARTE.cuenta, etiqueta: "Mi cuenta" }
    : // Mi cuenta (entrega 2A): ahí se llega al tema desde «Más».
      { href: RUTA_PARTE.cuenta, etiqueta: "Mi cuenta" };
  return (
    <EditorTema inicial={deFilaBase(fila)} editable={Boolean(fila?.editable)} volver={volver} />
  );
}
