import type { Metadata } from "next";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { ListaGruposPiso, PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Piso · Configuración" };

/**
 * Piso: la pantalla «Servicio» repartida en siete grupos. Ningún ajuste cambia de significado,
 * solo de lugar; la pantalla de antes (/jefatura/servicio) sigue completa en su ruta.
 */
export default function PaginaPiso() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.piso} titulo="Piso">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  await jefeDeLaPeticion();
  return (
    <PantallaDeConfiguracion titulo="Piso">
      <ListaGruposPiso />
    </PantallaDeConfiguracion>
  );
}
