import type { Metadata } from "next";
import { EnlaceTransicion, Icono, Pantalla } from "@/componentes/ui";
import { contarClaves } from "@/lib/material/claves";
import { plural } from "@/lib/material/contratos";
import { RUTA_CLAVES, RUTA_PROVEEDORES, RUTA_SISTEMAS } from "@/lib/material/rutas";
import {
  leerConteoSistemas,
  leerEmpresas,
  leerResumenCatalogo,
} from "@/lib/datos/material/lecturas";
import { Entrada } from "./Entrada";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { PaginaDelJefe } from "../_comun/piezas";

export const metadata: Metadata = { title: "Material · Configuración" };

/**
 * Configuración › Material (docs/especificacion/
 * material-de-osteosintesis.md §1; maqueta material-configuracion.html, inicio): tres entradas del
 * mismo peso, en este orden, cada una con su conteo.
 */
export default function PaginaMaterial() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.material} titulo="Material de osteosíntesis">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [resumen, sistemas, empresas] = await Promise.all([
    leerResumenCatalogo(cliente),
    leerConteoSistemas(cliente),
    leerEmpresas(cliente),
  ]);
  const conContrato = empresas.filter(
    (e) => e.estado === "vigente" || e.estado === "extension",
  ).length;
  const enExtension = empresas.filter((e) => e.activo && e.estado === "extension");
  return (
    <Pantalla titulo="Material de osteosíntesis" ancho="amplio">
      {enExtension.length ? (
        <EnlaceTransicion
          href={RUTA_PROVEEDORES}
          transicion="avanzar"
          className="mb-4 flex min-h-12 items-center gap-2.5 rounded-[14px] bg-naranja-suave px-4 py-2 text-subencabezado font-semibold text-naranja-texto focus-visible:outline-3 focus-visible:outline-foco"
        >
          <Icono nombre="reloj" tamano={17} grosor={2.4} className="shrink-0" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {enExtension.length === 1
              ? `${enExtension[0].nombre}: contrato en extensión`
              : `${enExtension.length} contratos en extensión`}
          </span>
          <Icono nombre="chevron-derecha" tamano={14} grosor={2.6} className="shrink-0" />
        </EnlaceTransicion>
      ) : null}
      <ul role="list" className="grid list-none grid-cols-1 gap-3 pl-0 md:grid-cols-3">
        <Entrada
          icono="edificio"
          titulo="Proveedores y contratos"
          estado={
            empresas.length
              ? `${plural(empresas.length, "proveedor", "proveedores")} · ${conContrato} con contrato vigente`
              : "Empresas, contratos y precios"
          }
          href={RUTA_PROVEEDORES}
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
