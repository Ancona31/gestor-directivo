import type { Metadata } from "next";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { PaginaDelJefe, ParteReservada } from "../_comun/piezas";

export const metadata: Metadata = { title: "Material · Configuración" };

/** Material: su lugar en Configuración. Su pantalla llega con el bloque de Material. */
export default function PaginaMaterial() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.material} titulo="Material">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  await jefeDeLaPeticion();
  return <ParteReservada clave="material" titulo="Claves y contratos" valor="Disponible pronto" />;
}
