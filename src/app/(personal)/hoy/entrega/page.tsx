import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { Reiniciable } from "@/componentes/censo/salidas/EmbudosSalida";
import { EntregaGuardia } from "@/componentes/censo/salidas/EntregaGuardia";
import { leerEntregaDeGuardia } from "@/lib/datos/censo";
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
  const quien = await leerQuien();
  const entrega = await leerEntregaDeGuardia(cliente).catch(() => null);
  if (!entrega)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <ErrorAlCargar mensaje="No se pudo cargar la entrega. Revisa la conexión e intenta de nuevo." />
      </main>
    );
  return (
    <Reiniciable>
      <EntregaGuardia entrega={entrega} quien={quien.nombre} />
    </Reiniciable>
  );
}
