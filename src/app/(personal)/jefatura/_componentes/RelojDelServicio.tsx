import type { ReactNode } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import { jefeDeLaPeticion } from "../datos";

/** La hora del servidor y la zona del hospital del jefe, para las pantallas donde se elige un día. */
export async function RelojDelServicio({ children }: { children: ReactNode }) {
  const { jefe } = await jefeDeLaPeticion();
  return (
    <ProveedorReloj instante={ahoraDelServidor().toISOString()} zona={jefe.zonaHoraria}>
      {children}
    </ProveedorReloj>
  );
}
