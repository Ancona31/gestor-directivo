import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso, Pantalla } from "@/componentes/ui";
import { leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { leerConcentrado, leerMedicosDeBase } from "@/lib/datos/quirofano/solicitudes-servicio";
import { RUTA_QUIROFANO, RUTA_SOLICITUDES_SERVICIO } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { Concentrado } from "../_solicitudes/Concentrado";

export const metadata: Metadata = { title: "Solicitudes de cirugía" };

/**
 * Quirófano › Solicitudes (E4D; maqueta aprobada quirofano-solicitudes-concentrado.html): el
 * concentrado de las solicitudes de cirugía de consulta externa del servicio, para el jefe y su
 * suplente: las abiertas siempre y las cerradas de los últimos 3 meses, con «Ver más». Quien no es jefatura vuelve a «Mi servicio» aunque llegue por la URL (la base,
 * además, no le da la lectura).
 */
export default function PaginaSolicitudes() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_SOLICITUDES_SERVICIO} quien={null}>
          <CargandoPiso titulo="Solicitudes de cirugía" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [{ cliente, captura }, quien] = await Promise.all([capturaDeLaPeticion(), leerQuien()]);
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  const [inicial, vigencias, medicos] = await Promise.all([
    leerConcentrado(cliente).catch(() => null),
    leerVigenciasExterna(cliente).catch(() => null),
    leerMedicosDeBase(cliente).catch(() => null),
  ]);
  return (
    <MarcoPiso activo={RUTA_SOLICITUDES_SERVICIO} quien={quien}>
      {inicial && vigencias ? (
        <Concentrado
          inicial={inicial}
          hoy={vigencias.hoy}
          zona={vigencias.zona}
          umbralEspera={vigencias.espera}
          vigencias={vigencias.vigencias}
          medicos={medicos}
          yo={{ id: captura.personalId ?? null }}
        />
      ) : (
        <Pantalla titulo="Solicitudes de cirugía">
          <Aviso tono="error" titulo="No se pudo cargar">
            Revisa la conexión y vuelve a intentarlo.
          </Aviso>
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
