import type { Metadata } from "next";
import { IDENTIDAD_VACIA } from "@/lib/dominio/identidad";
import { RUTA_LOGO_MEMBRETE } from "@/lib/navegacion/configuracion";
import { leerIdentidad } from "@/lib/servidor/identidad";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { Identidad } from "../../../jefatura/identidad/Identidad";
import { PaginaDelJefe } from "../../_comun/piezas";

export const metadata: Metadata = { title: "Logo y membrete · Configuración" };

/**
 * Hospital e identidad › Logo y membrete: la misma pantalla de Identidad de la unidad, sin los
 * catálogos de los formatos (esos van en Piso › Impresos y formatos). Solo el jefe titular la
 * cambia (1100); el suplente la ve con candado.
 */
export default function PaginaLogoMembrete() {
  return (
    <PaginaDelJefe activo={RUTA_LOGO_MEMBRETE} titulo="Identidad de la unidad">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const identidad = await leerIdentidad(cliente).then((i) => i ?? IDENTIDAD_VACIA);
  return <Identidad identidad={identidad} titular={jefe.titular} />;
}
