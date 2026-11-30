import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { Reiniciable } from "@/componentes/censo/salidas/EmbudosSalida";
import { EntregaGuardia, type PersonaQueRecibe } from "@/componentes/censo/salidas/EntregaGuardia";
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

const ORDEN_TIPO: Record<string, number> = { residente: 0, medico_base: 1, jefe: 2 };

async function Contenido() {
  const { cliente, captura } = await capturaDeLaPeticion();
  const quien = await leerQuien();
  const [entrega, lista] = await Promise.all([
    leerEntregaDeGuardia(cliente).catch(() => null),
    // Quién puede recibir: el personal activo del servicio (RLS), menos quien entrega.
    cliente
      .from("personal_lista")
      .select("id, nombre_completo, tipo")
      .then((r) => r.data ?? []),
  ]);
  const personal: PersonaQueRecibe[] = lista
    .filter((x) => x.id && x.nombre_completo && x.id !== captura.personalId)
    .sort(
      (a, b) =>
        (ORDEN_TIPO[a.tipo ?? ""] ?? 9) - (ORDEN_TIPO[b.tipo ?? ""] ?? 9) ||
        (a.nombre_completo ?? "").localeCompare(b.nombre_completo ?? "", "es"),
    )
    .map((x) => ({ id: x.id!, nombre: x.nombre_completo!, tipo: x.tipo ?? null }));
  if (!entrega)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <ErrorAlCargar mensaje="No se pudo cargar la entrega. Revisa la conexión e intenta de nuevo." />
      </main>
    );
  return (
    <Reiniciable>
      <EntregaGuardia entrega={entrega} quien={quien.nombre} personal={personal} />
    </Reiniciable>
  );
}
