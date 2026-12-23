import type { Metadata } from "next";
import { leerResumenCatalogo } from "@/lib/datos/material/lecturas";
import { Claves } from "./Claves";
import { grupoMaterial, RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { PaginaDelJefe } from "../../_comun/piezas";

const GRUPO = grupoMaterial("claves");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Catálogo de claves (docs/especificacion/material-de-osteosintesis.md §5): el catálogo nacional
 * con el nombre corto y los otros nombres de este servicio. Solo jefe o suplente (la base lo exige
 * en cada lectura y cambio). Sin precios en esta etapa.
 */
export default function PaginaClaves() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.material} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const resumen = await leerResumenCatalogo(cliente);
  return <Claves total={resumen.total} categorias={resumen.categorias} />;
}
