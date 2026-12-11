import type { Metadata } from "next";
import { Suspense } from "react";
import { RUTA_MATERIAL } from "@/lib/material/rutas";
import { CargandoPantalla, MarcoJefatura } from "../../_componentes/MarcoJefatura";
import { leerQuienLoTrae, leerResumenCatalogo, leerSistemas } from "../datos";
import { Sistemas } from "./Sistemas";

export const metadata: Metadata = {
  title: "Sistemas de osteosíntesis · Material de osteosíntesis",
};

/**
 * Sistemas de osteosíntesis (docs/especificacion/material-de-osteosintesis.md §6): lo que el médico
 * escoge al pedir, con sus piezas y juegos completos. Los sugeridos de fábrica quedan activos y se
 * pueden pedir aunque no haya contrato. Solo jefe o suplente (la base lo exige en cada lectura y
 * cambio). Sin precios; «Este año lo trae…» sale de Proveedores y contratos.
 */
export default function PaginaSistemas() {
  return (
    <MarcoJefatura activo={RUTA_MATERIAL}>
      <Suspense fallback={<CargandoPantalla titulo="Sistemas de osteosíntesis" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [datos, catalogo, quien] = await Promise.all([
    leerSistemas(),
    leerResumenCatalogo(),
    leerQuienLoTrae(),
  ]);
  return (
    <Sistemas
      contratadas={quien.contratadas}
      repartos={quien.repartos}
      sistemas={datos.sistemas}
      regiones={datos.regiones}
      juegos={datos.juegos}
      categorias={catalogo.categorias}
    />
  );
}
