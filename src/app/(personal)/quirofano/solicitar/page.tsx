import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso, Pantalla } from "@/componentes/ui";
import { leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import {
  puedeSolicitarExterna,
  RUTA_QUIROFANO,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { FormularioSolicitud } from "../_externa/FormularioSolicitud";

export const metadata: Metadata = { title: "Solicitud de consulta externa" };

/**
 * Solicitud de consulta externa (plan técnico de Quirófano §4.1 y §7.3, Q2B): el médico de base (o
 * el jefe) manda a un paciente a la cola de programación del servicio, con su sesión de siempre.
 * Quien no manda (residentes, la computadora del piso) vuelve a «Mi servicio» aunque llegue por la
 * URL (decisión del jefe, 11 dic). La base decide de todos modos (app.fn_solicitar_externa).
 */
export default function PaginaSolicitar() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_SOLICITAR_EXTERNA} quien={null}>
          <CargandoPiso titulo="Solicitud de consulta externa" />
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
  const vigencias = await leerVigenciasExterna(cliente).catch(() => null);
  return (
    <MarcoPiso activo={RUTA_SOLICITAR_EXTERNA} quien={quien}>
      <Pantalla
        titulo="Solicitud de consulta externa"
        subtitulo="Manda a un paciente a la cola de programación. Solo con el protocolo completo y vigente."
      >
        {vigencias ? (
          <FormularioSolicitud hoy={vigencias.hoy} vigencias={vigencias.vigencias} puedeEnviar />
        ) : (
          <Aviso tono="error" titulo="No se pudo cargar">
            Revisa la conexión y vuelve a intentarlo.
          </Aviso>
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
