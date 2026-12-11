import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { contarClaves } from "@/lib/material/claves";
import { RUTA_CLAVES, RUTA_MATERIAL, RUTA_SISTEMAS } from "@/lib/material/rutas";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerConteoSistemas, leerResumenCatalogo } from "./datos";
import { Entrada } from "./Entrada";

export const metadata: Metadata = { title: "Material de osteosíntesis · Jefatura" };

/**
 * Jefatura › Configuración › Material de osteosíntesis (docs/especificacion/
 * material-de-osteosintesis.md §1; maqueta material-configuracion.html, inicio): tres entradas del
 * mismo peso, en este orden. «Proveedores y contratos» llega en la etapa 2: se ve, pero sin
 * enlace, con «Próximamente».
 */
export default function PaginaMaterial() {
  return (
    <MarcoJefatura activo={RUTA_MATERIAL}>
      <Suspense fallback={<CargandoPantalla titulo="Material de osteosíntesis" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [resumen, sistemas] = await Promise.all([leerResumenCatalogo(), leerConteoSistemas()]);
  return (
    <Pantalla titulo="Material de osteosíntesis" ancho="amplio">
      <ul role="list" className="grid list-none grid-cols-1 gap-3 pl-0 md:grid-cols-3">
        <Entrada
          icono="edificio"
          titulo="Proveedores y contratos"
          estado="Empresas, contratos y precios"
        />
        <Entrada
          icono="etiqueta"
          titulo="Catálogo de claves"
          estado={`${contarClaves(resumen.total)} de trauma, ortopedia y columna`}
          href={RUTA_CLAVES}
        />
        <Entrada
          icono="documento"
          titulo="Sistemas de osteosíntesis"
          estado={`${sistemas.toLocaleString("es-MX")} ${sistemas === 1 ? "sistema listo" : "sistemas listos"} para pedir`}
          href={RUTA_SISTEMAS}
        />
      </ul>
    </Pantalla>
  );
}
