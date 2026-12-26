"use client";

import { useState } from "react";
import { registrarCompartido } from "@/app/(personal)/_piso/acciones-visor-adjuntos";
import { LectorPDF, papel } from "@/componentes/pdf";
import type { Adjunto } from "@/lib/dominio/censo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useAccionesDeArchivo } from "./fotos/acciones-de-archivo";
import { useAbrirArchivo } from "./fotos/ConservarFotos";

/** En papel también sale de la plataforma: sin su registro no se imprime. Devuelve qué falló. */
async function imprimir(a: Adjunto, documento: Blob): Promise<string | null> {
  const r = await registrarCompartido(a.archivo_id).catch(
    siFallaLaAccion(() => ({
      ok: false as const,
      error: "No hubo respuesta del servidor. Revisa la conexión.",
    })),
  );
  if (!r.ok) return r.error;
  return (await papel.imprimir(documento).catch(() => null)) === "abierto"
    ? null
    : "No se abrió la ventana de imprimir. Descárgalo para imprimirlo.";
}

/**
 * Un documento del paciente en el lector de PDF. Lo baja `VisorAdjuntos` la primera vez que se abre
 * uno: por eso todo lo del PDF va aquí y no allá.
 */
export default function DocumentoPdf({
  adjunto,
  titulo,
  fecha,
  esJefe,
  alCerrar,
  alAnulado,
  alAnterior,
  alSiguiente,
}: {
  adjunto: Adjunto | null;
  titulo: string;
  fecha: string | null;
  esJefe: boolean;
  alCerrar: () => void;
  alAnulado: (a: Adjunto) => void;
  alAnterior?: (() => void) | null;
  alSiguiente?: (() => void) | null;
}) {
  const abrir = useAbrirArchivo();
  const [blob, setBlob] = useState<Blob | null>(null);
  const acciones = useAccionesDeArchivo({ adjunto, blob, esJefe, alAnulado, imprimir });
  const sacar = acciones.puedeCompartir ? "compartir" : "descargar";
  return (
    <>
      <LectorPDF
        abierto={adjunto !== null}
        alCerrar={alCerrar}
        clave={adjunto?.archivo_id ?? ""}
        titulo={titulo}
        detalle={[fecha, adjunto?.creado_por?.nombre].filter(Boolean).join(" · ")}
        bytes={adjunto?.bytes}
        abrir={(o) => abrir(adjunto!.archivo_id, o)}
        alTener={setBlob}
        alDescargar={() => acciones.pedir("descargar")}
        alAnterior={alAnterior}
        alSiguiente={alSiguiente}
        acciones={[
          {
            etiqueta: "Imprimir",
            icono: "imprimir",
            // En teléfonos y tabletas quien imprime es la hoja de compartir del sistema.
            alTocar: () =>
              acciones.pedir(
                acciones.puedeCompartir && papel.esCompartir() ? "compartir" : "imprimir",
              ),
            necesitaArchivo: true,
            ocupada: acciones.ocupado,
          },
          {
            etiqueta: acciones.puedeCompartir ? "Compartir" : "Descargar",
            icono: sacar,
            alTocar: () => acciones.pedir(sacar),
            necesitaArchivo: true,
          },
          ...(esJefe
            ? [{ etiqueta: "Anular…", icono: "basura" as const, alTocar: acciones.pedirAnular }]
            : []),
        ]}
      />
      {acciones.capas}
    </>
  );
}
