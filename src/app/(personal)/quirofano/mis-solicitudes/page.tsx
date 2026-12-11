import type { Metadata } from "next";
import { Suspense } from "react";
import { Aviso, Icono, Pantalla, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { leerMisSolicitudes, leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { RUTA_MIS_SOLICITUDES, RUTA_SOLICITAR_EXTERNA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { MisSolicitudes } from "../_externa/MisSolicitudes";

export const metadata: Metadata = { title: "Mis solicitudes" };

/** «Mis solicitudes» (Q2B): el médico ve los pacientes que mandó a programar y su estado. */
export default function PaginaMisSolicitudes() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_MIS_SOLICITUDES} quien={null}>
          <CargandoPiso titulo="Mis solicitudes" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [{ cliente }, quien] = await Promise.all([capturaDeLaPeticion(), leerQuien()]);
  const residente = quien.tipo === "residente";
  const [lista, vigencias] = residente
    ? [null, null]
    : await Promise.all([
        leerMisSolicitudes(cliente).catch(() => null),
        leerVigenciasExterna(cliente).catch(() => null),
      ]);
  return (
    <MarcoPiso activo={RUTA_MIS_SOLICITUDES} quien={quien}>
      <Pantalla
        titulo="Mis solicitudes"
        subtitulo="Los pacientes que mandaste a programar"
        acciones={
          residente ? undefined : (
            <EnlaceTransicion
              href={RUTA_SOLICITAR_EXTERNA}
              transicion="avanzar"
              className={clasesBoton({ variante: "tintado", tamano: "compacto" }) + " gap-1 px-3.5"}
            >
              <Icono nombre="mas" tamano={17} />
              Nueva solicitud
            </EnlaceTransicion>
          )
        }
      >
        {residente ? (
          <Aviso tono="info" titulo="Los residentes no mandan solicitudes">
            Ves el tablero y la hoja del día.
          </Aviso>
        ) : lista && vigencias ? (
          <MisSolicitudes
            solicitudes={lista}
            hoy={vigencias.hoy}
            espera={vigencias.espera}
            prolongada={vigencias.prolongada}
            zona={vigencias.zona}
          />
        ) : (
          <Aviso tono="error" titulo="No se pudo cargar">
            Revisa la conexión y vuelve a intentarlo.
          </Aviso>
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
