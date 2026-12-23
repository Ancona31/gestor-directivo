import type { ReactNode } from "react";
import { Pantalla } from "@/componentes/ui";
import type { ClavePestanaPersonas } from "@/lib/navegacion/configuracion";
import { PestanasPersonas } from "./Pestanas";

/**
 * La pantalla de Personas y acceso: el título y, debajo y pegadas a él, las pestañas por tipo de
 * persona (Solicitudes · Médicos de base · Residentes · Colegiada · Proveedores · Equipos).
 */
export function PantallaPersonas({
  actual,
  esperan,
  children,
}: {
  actual: ClavePestanaPersonas;
  esperan: number;
  children: ReactNode;
}) {
  return (
    <Pantalla
      titulo="Personas y acceso"
      ancho="amplio"
      encabezado={<PestanasPersonas actual={actual} esperan={esperan} />}
    >
      <div className="flex min-w-0 flex-col gap-6 pb-8">{children}</div>
    </Pantalla>
  );
}
