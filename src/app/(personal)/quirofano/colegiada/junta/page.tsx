import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import { ProveedorCompromisos } from "@/componentes/quirofano/mesa/compromisos/contexto";
import { BotonPresentes } from "@/componentes/quirofano/mesa/junta/BotonPresentes";
import { PasoCompromisos } from "@/componentes/quirofano/mesa/junta/PasoCompromisos";
import { PasoJuntaPasada } from "@/componentes/quirofano/mesa/junta/PasoJuntaPasada";
import { leerMesaSemana } from "@/lib/datos/quirofano/mesa/lecturas";
import { fechaMerida } from "@/lib/dominio/fechas";
import { esFecha, lunesDe, tituloSemana } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../../_piso/MarcoPiso";
import { LlegaALaJunta } from "./LlegaALaJunta";
import "@/componentes/quirofano/quirofano.css";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Junta" };

/**
 * La junta del moderador, piezas de P3 (mesa-decisiones.md §10–§11): paso 1 «Junta pasada», paso 4
 * «Compromisos» y los presentes (bolitas + hoja). Mientras la mesa (P1) no las monte en su panel
 * del orden del día, aquí se prueban tal cual; al integrar (P6) esta dirección puede retirarse.
 * Quien abre la junta durante la sesión queda presente solo. `?semana=AAAA-MM-DD`.
 */
export default function PaginaJuntaColegiada({
  searchParams,
}: PageProps<"/quirofano/colegiada/junta">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
          <CargandoPiso titulo="Junta" />
        </MarcoPiso>
      }
    >
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [quien, { cliente }, busqueda] = await Promise.all([
    leerQuien(),
    capturaDeLaPeticion(),
    searchParams,
  ]);
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  const pedida =
    typeof busqueda.semana === "string" && esFecha(busqueda.semana) ? busqueda.semana : null;
  const lunes = lunesDe(pedida ?? fechaMerida(new Date()));
  const lectura = await leerMesaSemana(cliente, { lunes });
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
      <Pantalla
        titulo="Junta"
        subtitulo={tituloSemana(lunes)}
        ancho="amplio"
        volver={{ href: RUTA_QUIROFANO_COLEGIADA, etiqueta: "Colegiada" }}
        acciones={lectura ? <BotonPresentes lectura={lectura} /> : undefined}
      >
        {lectura ? (
          <ProveedorCompromisos lectura={lectura}>
            <LlegaALaJunta cicloId={lectura.ciclo?.id ?? null} fase={lectura.fase} />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" data-junta-p3="">
              <div className="min-w-0 rounded-[22px] bg-superficie p-4 shadow-[0_0_0_0.5px_var(--color-separador)]">
                <PasoJuntaPasada lectura={lectura} />
              </div>
              <div className="min-w-0 rounded-[22px] bg-superficie p-4 shadow-[0_0_0_0.5px_var(--color-separador)]">
                <PasoCompromisos lectura={lectura} />
              </div>
            </div>
          </ProveedorCompromisos>
        ) : (
          <EstadoVacio
            icono="personas"
            titulo="La colegiada aún no está lista"
            descripcion="Cuando el quirófano del hospital esté configurado, aquí verás la junta."
          />
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
