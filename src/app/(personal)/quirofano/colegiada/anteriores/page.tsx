import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RUTA_COLEGIADAS_ANTERIORES } from "@/lib/dominio/quirofano/copias";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../../_piso/MarcoPiso";
import { ListadoDeColegiadas } from "../_anteriores/Listado";

export const metadata: Metadata = { title: "Colegiadas anteriores" };

/** Las colegiadas guardadas, dentro de la app: las ve quien ve la mesa aquí (el jefe y su suplente). */
export default function PaginaColegiadasAnteriores() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
          <CargandoPiso titulo="Colegiadas anteriores" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [quien, { cliente }] = await Promise.all([leerQuien(), capturaDeLaPeticion()]);
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
      <ListadoDeColegiadas
        cliente={cliente}
        ruta={RUTA_COLEGIADAS_ANTERIORES}
        volver={RUTA_QUIROFANO_COLEGIADA}
      />
    </MarcoPiso>
  );
}
