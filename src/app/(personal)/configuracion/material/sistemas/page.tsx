import type { Metadata } from "next";
import { leerQuienLoTrae, leerSistemas } from "@/lib/datos/material/lecturas";
import { Sistemas } from "./Sistemas";
import { grupoMaterial, RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { PaginaDelJefe } from "../../_comun/piezas";

const GRUPO = grupoMaterial("sistemas");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Sistemas de osteosíntesis (docs/especificacion/material-de-osteosintesis.md §6): lo que el médico
 * escoge al pedir, con sus piezas y juegos completos. Los sugeridos de fábrica quedan activos y se
 * pueden pedir aunque no haya contrato. Solo jefe o suplente (la base lo exige en cada lectura y
 * cambio). Sin precios; «Este año lo trae…» sale de Proveedores y contratos.
 */
export default function PaginaSistemas() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.material} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [datos, quien] = await Promise.all([leerSistemas(cliente), leerQuienLoTrae(cliente)]);
  return (
    <Sistemas
      contratadas={quien.contratadas}
      repartos={quien.repartos}
      sistemas={datos.sistemas}
      regiones={datos.regiones}
      juegos={datos.juegos}
    />
  );
}
