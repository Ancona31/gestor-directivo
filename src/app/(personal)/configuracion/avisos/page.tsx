import type { Metadata } from "next";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { PaginaDelJefe, ParteReservada } from "../_comun/piezas";

export const metadata: Metadata = { title: "Avisos · Configuración" };

/** Avisos (Telegram y correo): su lugar en Configuración; la sesión de Telegram lo diseña. */
export default function PaginaAvisos() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.avisos} titulo="Avisos">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  await jefeDeLaPeticion();
  return <ParteReservada clave="avisos" titulo="Telegram y correo" valor="En planeación" />;
}
