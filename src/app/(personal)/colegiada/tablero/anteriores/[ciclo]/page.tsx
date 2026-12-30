import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import {
  RUTA_COLEGIADAS_ANTERIORES,
  RUTA_COLEGIADAS_ANTERIORES_PIN,
} from "@/lib/dominio/quirofano/copias";
import { CopiaDeLaColegiada } from "../../../../quirofano/colegiada/_anteriores/Copia";
import { conJefatura } from "../../../_quirofano/MarcoQuirofanoColegiada";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Colegiada anterior" };

/** La copia de una colegiada para quien entra con nombre y PIN o modera sin jefatura. */
export default function PaginaColegiadaAnteriorTablero({
  params,
}: PageProps<"/colegiada/tablero/anteriores/[ciclo]">) {
  return (
    <main className="mesa-pantalla-completa">
      <Suspense
        fallback={<Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando la copia" />}
      >
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ ciclo: string }> }) {
  const [{ ciclo }, { cliente, contexto }] = await Promise.all([
    params,
    exigirGrupo(["colegiada_medico", "colegiada_asistente", "moderador", "jefe"]),
  ]);
  if (conJefatura(contexto)) redirect(`${RUTA_COLEGIADAS_ANTERIORES}/${encodeURIComponent(ciclo)}`);
  return (
    <CopiaDeLaColegiada cliente={cliente} ciclo={ciclo} ruta={RUTA_COLEGIADAS_ANTERIORES_PIN} />
  );
}
