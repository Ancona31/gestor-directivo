import type { Metadata } from "next";
import { Suspense } from "react";
import { deFilaBase } from "@/lib/apariencia/apariencia";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { EditorTema } from "./EditorTema";

export const metadata: Metadata = { title: "Tema · Gestor Directivo" };

/**
 * Tema de cada persona (0130): jefe, médicos de base y residentes. Va dentro del marco del piso
 * para que la vista previa sea la interfaz misma (ambiente, vidrio y barra lateral cambian en
 * vivo). Se llega desde Mi acceso (teléfono y computadora propios) y desde la jefatura.
 */
export default function PaginaTema() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/tema" quien={null}>
          <CargandoPiso titulo="Tema" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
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
    ? { href: "/jefatura", etiqueta: "Jefatura" }
    : quien.miAcceso
      ? { href: RUTA_MI_ACCESO, etiqueta: "Mi acceso" }
      : { href: "/hoy", etiqueta: "Hoy" };
  return (
    <MarcoPiso activo="/tema" quien={quien}>
      <EditorTema inicial={deFilaBase(fila)} editable={Boolean(fila?.editable)} volver={volver} />
    </MarcoPiso>
  );
}
