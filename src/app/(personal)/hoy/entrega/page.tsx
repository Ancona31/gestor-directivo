import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { Reiniciable } from "@/componentes/censo/salidas/EmbudosSalida";
import { EntregaGuardia } from "@/componentes/censo/salidas/EntregaGuardia";
import { leerEntregaDeGuardia } from "@/lib/datos/censo";
import { leerGuardiaEn, relevoDeLaEntrega } from "@/lib/datos/guardias";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";

export const metadata: Metadata = { title: "Entrega de guardia · Gestor Directivo" };

/** Entrega de guardia: embudo de orden fijo con portada por sección (`app.entrega_de_guardia()`). */
export default function PaginaEntrega() {
  return (
    <Suspense
      fallback={
        <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
          <CargandoEmbudo />
        </main>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { cliente } = await capturaDeLaPeticion();
  const [quien, entrega, guardia] = await Promise.all([
    leerQuien(),
    leerEntregaDeGuardia(cliente).catch(() => null),
    // De guardia a guardia (0185): la que entrega y la que recibe según la rotación (app.guardia_en).
    leerGuardiaEn(cliente).catch(() => null),
  ]);
  if (!entrega)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <ErrorAlCargar mensaje="No se pudo cargar la entrega. Revisa la conexión e intenta de nuevo." />
      </main>
    );
  return (
    <Reiniciable>
      <EntregaGuardia
        entrega={entrega}
        relevo={relevoDeLaEntrega(guardia)}
        // Solo los residentes la cierran; el jefe y los médicos de base la recorren en lectura.
        // La base lo exige (app.fn_entregar_guardia); aquí solo se decide qué se ve.
        puedeCerrar={quien.tipo === "residente"}
        esJefe={quien.esJefe}
      />
    </Reiniciable>
  );
}
