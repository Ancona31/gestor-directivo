import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { RUTA_MAS } from "@/lib/navegacion/bloques";
import type { Quien } from "../../_piso/datos";
import { MarcoPiso } from "../../_piso/MarcoPiso";
import { CerrarSesion } from "../../mas/CerrarSesion";
import { leerMiAcceso } from "../../mi-acceso/datos";
import { MiAcceso } from "../../mi-acceso/MiAcceso";

/**
 * «Mi cuenta» de quien no es jefe (médico de base, residente, la computadora del piso): su única
 * parte de Configuración, sin lista de partes (propuesta configuracion-organizacion §4). En su
 * teléfono o computadora propia es «Mi acceso» tal cual (foto, PIN, huella, equipos, tema, cerrar
 * accesos); en la computadora compartida del piso, el tema y cerrar sesión, como en «Más».
 */
export async function MiCuentaDelPersonal({ quien, activo }: { quien: Quien; activo: string }) {
  // En el teléfono se llega desde «Más»; en escritorio la barra lateral ya está a la vista.
  const volver = { href: RUTA_MAS, etiqueta: "Más", soloTelefono: true };
  return (
    <MarcoPiso activo={activo} quien={quien}>
      {quien.miAcceso ? (
        <MiAcceso {...await leerMiAcceso()} titulo="Mi cuenta" volver={volver} />
      ) : (
        <Pantalla titulo="Mi cuenta" volver={volver}>
          <div className="flex flex-col gap-8 pb-8">
            <Lista>
              <FilaLista
                href={RUTA_TEMA}
                icono="luna"
                colorIcono="indigo"
                titulo="Tema"
                detalle="Color del modo claro y claro u oscuro"
              />
              <CerrarSesion esJefe={false} />
            </Lista>
          </div>
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
