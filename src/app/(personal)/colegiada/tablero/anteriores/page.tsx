import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import {
  RUTA_COLEGIADAS_ANTERIORES,
  RUTA_COLEGIADAS_ANTERIORES_PIN,
} from "@/lib/dominio/quirofano/copias";
import { ListadoDeColegiadas } from "../../../quirofano/colegiada/_anteriores/Listado";
import { conJefatura } from "../../_quirofano/MarcoQuirofanoColegiada";

export const metadata: Metadata = { title: "Colegiadas anteriores" };

/** Las colegiadas guardadas para quien entra a la mesa con nombre y PIN o modera sin jefatura. */
export default function PaginaColegiadasAnterioresTablero() {
  return (
    <main className="flex min-h-dvh flex-col">
      <Suspense
        fallback={
          <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando las colegiadas" />
        }
      >
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo([
    "colegiada_medico",
    "colegiada_asistente",
    "moderador",
    "jefe",
  ]);
  if (conJefatura(contexto)) redirect(RUTA_COLEGIADAS_ANTERIORES);
  return (
    <ListadoDeColegiadas
      cliente={cliente}
      ruta={RUTA_COLEGIADAS_ANTERIORES_PIN}
      volver={`${RUTA_COLEGIADA}/tablero`}
    />
  );
}
