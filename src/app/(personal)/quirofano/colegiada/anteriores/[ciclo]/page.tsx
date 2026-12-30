import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RUTA_COLEGIADAS_ANTERIORES } from "@/lib/dominio/quirofano/copias";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { EsperaDeRuta } from "../../../../jefatura/_componentes/MarcoJefatura";
import { capturaDeLaPeticion, leerQuien } from "../../../../_piso/datos";
import { MarcoPiso } from "../../../../_piso/MarcoPiso";
import { CopiaDeLaColegiada } from "../../_anteriores/Copia";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Colegiada anterior" };

/** La copia de una colegiada, dentro de la app. Los nombres los pone la base según quién mira. */
export default function PaginaColegiadaAnterior({
  params,
}: PageProps<"/quirofano/colegiada/anteriores/[ciclo]">) {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ ciclo: string }> }) {
  const [{ ciclo }, quien, { cliente }] = await Promise.all([
    params,
    leerQuien(),
    capturaDeLaPeticion(),
  ]);
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
      <div className="mesa-pantalla">
        <CopiaDeLaColegiada cliente={cliente} ciclo={ciclo} ruta={RUTA_COLEGIADAS_ANTERIORES} />
      </div>
    </MarcoPiso>
  );
}
