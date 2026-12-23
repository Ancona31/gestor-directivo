import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { Accesos } from "../../../jefatura/accesos/Accesos";
import { leerAccesos } from "../../../jefatura/accesos/datos";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaPersonas } from "../_personas/PantallaPersonas";

const PESTANA = pestanaPersonas("proveedores");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * Personas y acceso › Proveedores (entrega 2A): la lista de proveedores de Accesos, tal cual (su
 * «⋯», su ficha, «Agregar proveedores» y la baja; los dan de alta y de baja el jefe y su
 * suplente). Contratos y precios siguen en Material.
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
      <Accesos lectura={lectura} vista="proveedores" />
      <Lista>
        <FilaLista
          icono="capas"
          colorIcono="naranja"
          titulo="Contratos y precios"
          detalle="En Material"
          valor="Pronto"
        />
      </Lista>
    </PantallaPersonas>
  );
}
