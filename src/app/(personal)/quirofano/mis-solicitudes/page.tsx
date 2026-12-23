import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso, Icono, Pantalla, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { leerMisSolicitudes, leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import {
  puedeSolicitarExterna,
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { MisSolicitudes } from "../_externa/MisSolicitudes";

export const metadata: Metadata = { title: "Mis solicitudes" };

/**
 * «Mis solicitudes» (Q2B): el médico ve los pacientes que mandó a programar y su estado, y retira
 * la que aún no tiene fecha (QX). Quien no manda (residentes, la computadora del piso) vuelve a «Mi
 * servicio» aunque llegue por la URL.
 */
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
  if (!puedeSolicitarExterna(quien.tipo)) redirect(RUTA_QUIROFANO);
  const [lista, vigencias] = await Promise.all([
    leerMisSolicitudes(cliente).catch(() => null),
    leerVigenciasExterna(cliente).catch(() => null),
  ]);
  return (
    <MarcoPiso activo={RUTA_MIS_SOLICITUDES} quien={quien}>
      <Pantalla
        titulo="Mis solicitudes"
        subtitulo="Los pacientes que mandaste a programar"
        acciones={
          <EnlaceTransicion
            href={RUTA_SOLICITAR_EXTERNA}
            transicion="avanzar"
            className={clasesBoton({ variante: "tintado", tamano: "compacto" }) + " gap-1 px-3.5"}
          >
            <Icono nombre="mas" tamano={17} />
            <span>
              Nueva<span className="max-md:sr-only"> solicitud</span>
            </span>
          </EnlaceTransicion>
        }
      >
        {lista && vigencias ? (
          <MisSolicitudes
            solicitudes={lista}
            hoy={vigencias.hoy}
            espera={vigencias.espera}
            prolongada={vigencias.prolongada}
            vigencias={vigencias.vigencias}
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
