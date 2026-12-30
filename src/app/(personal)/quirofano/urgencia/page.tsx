import type { Metadata } from "next";
import { Suspense } from "react";
import { Aviso, Pantalla } from "@/componentes/ui";
import { leerFormularioUrgencia } from "@/lib/datos/quirofano/urgencias";
import { RUTA_URGENCIA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { FormularioUrgencia } from "../_urgencias/FormularioUrgencia";

export const metadata: Metadata = { title: "Cirugía de urgencia" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Solicitar cirugía de urgencia (plan técnico de Quirófano §4.1 y §7.4, Q3C; quirofano-dia.md §5):
 * cualquiera del servicio (residentes, médicos de base, jefe) la registra con su sesión. Es un
 * registro: no reserva sala ni hora; la hoja oficial sale del sistema institucional. La base decide
 * (app.fn_solicitar_urgencia) y la deja en la guardia en la que entró.
 */
export default function PaginaUrgencia({ searchParams }: PageProps<"/quirofano/urgencia">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_URGENCIA} quien={null} pantallaCompleta>
          <CargandoPiso titulo="Cirugía de urgencia" />
        </MarcoPiso>
      }
    >
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/quirofano/urgencia">, "searchParams">) {
  const [{ cliente }, quien, { paciente }] = await Promise.all([
    capturaDeLaPeticion(),
    leerQuien(),
    searchParams,
  ]);
  const base = await leerFormularioUrgencia(cliente);
  return (
    <MarcoPiso activo={RUTA_URGENCIA} quien={quien} pantallaCompleta>
      <Pantalla
        titulo="Cirugía de urgencia"
        subtitulo="Es un registro: no aparta sala. La hoja oficial sale del sistema institucional."
      >
        {base ? (
          <FormularioUrgencia
            base={base}
            esJefe={quien.esJefe}
            // «Solicitar urgencia» desde la ficha: la estancia llega ya elegida.
            llega={
              typeof paciente === "string" && UUID.test(paciente) ? paciente.toLowerCase() : null
            }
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
