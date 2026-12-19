import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import { ProveedorCompromisos } from "@/componentes/quirofano/mesa/compromisos/contexto";
import { VistaCompromisos } from "@/componentes/quirofano/mesa/compromisos/VistaCompromisos";
import { leerMesaSemana } from "@/lib/datos/quirofano/mesa/lecturas";
import { fechaMerida } from "@/lib/dominio/fechas";
import { esFecha, lunesDe, tituloSemana } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../../_piso/MarcoPiso";
import "@/componentes/quirofano/quirofano.css";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Compromisos" };

/**
 * Compromisos de la colegiada (P3; mesa-decisiones.md §9): la vista «Compromisos» de la mesa en su
 * propia dirección, con filtros por servicio responsable y por servicio quirúrgico. El moderador
 * agrega los generales aquí; jefes: solo lectura. La mesa (P1) monta la misma vista en su selector.
 * `?semana=AAAA-MM-DD` (cualquier día de la semana).
 */
export default function PaginaCompromisosColegiada({
  searchParams,
}: PageProps<"/quirofano/colegiada/compromisos">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
          <CargandoPiso titulo="Compromisos" />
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
        titulo="Compromisos"
        subtitulo={tituloSemana(lunes)}
        ancho="amplio"
        volver={{ href: RUTA_QUIROFANO_COLEGIADA, etiqueta: "Colegiada" }}
      >
        {lectura ? (
          <ProveedorCompromisos lectura={lectura}>
            <VistaCompromisos lectura={lectura} />
          </ProveedorCompromisos>
        ) : (
          <EstadoVacio
            icono="personas"
            titulo="La colegiada aún no está lista"
            descripcion="Cuando el quirófano del hospital esté configurado, aquí verás los compromisos de la junta."
          />
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
