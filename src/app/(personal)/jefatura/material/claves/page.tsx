import type { Metadata } from "next";
import { Suspense } from "react";
import { RUTA_MATERIAL } from "@/lib/material/rutas";
import { CargandoPantalla, MarcoJefatura } from "../../_componentes/MarcoJefatura";
import { leerResumenCatalogo } from "../datos";
import { Claves } from "./Claves";

export const metadata: Metadata = { title: "Catálogo de claves · Material de osteosíntesis" };

/**
 * Catálogo de claves (docs/especificacion/material-de-osteosintesis.md §5): el catálogo nacional
 * con el nombre corto y los otros nombres de este servicio. Solo jefe o suplente (la base lo exige
 * en cada lectura y cambio). Sin precios en esta etapa.
 */
export default function PaginaClaves() {
  return (
    <MarcoJefatura activo={RUTA_MATERIAL}>
      <Suspense fallback={<CargandoPantalla titulo="Catálogo de claves" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const resumen = await leerResumenCatalogo();
  return <Claves total={resumen.total} categorias={resumen.categorias} />;
}
