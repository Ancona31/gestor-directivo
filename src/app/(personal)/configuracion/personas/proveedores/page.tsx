import type { Metadata } from "next";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { Accesos } from "../../../jefatura/accesos/Accesos";
import { leerAccesos } from "../../../jefatura/accesos/datos";
import { PaginaDelJefe } from "../../_comun/piezas";
import { RelojDelServicio } from "../../../jefatura/_componentes/RelojDelServicio";
import { PantallaPersonas } from "../_personas/PantallaPersonas";

const PESTANA = pestanaPersonas("proveedores");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * Personas y acceso › Proveedores (entrega 2A): la lista de proveedores de Accesos, tal cual (su
 * «⋯», su ficha, «Agregar proveedores» y la baja; los dan de alta y de baja el jefe y su
 * suplente). Contratos y precios, en Configuración › Material.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={PESTANA.href} titulo="Personas y acceso">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const lectura = await leerAccesos();
  return (
    <PantallaPersonas
      actual="proveedores"
      esperan={lectura.solicitudes.filter((s) => s.estado === "pendiente").length}
    >
      <RelojDelServicio>
        <Accesos lectura={lectura} vista="proveedores" />
      </RelojDelServicio>
    </PantallaPersonas>
  );
}
