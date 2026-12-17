import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, Pantalla, PildoraDelMarco } from "@/componentes/ui";
import type { VistaTablero } from "@/componentes/quirofano";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import {
  cargarTableroColegiado,
  leerAgregarPendientes,
} from "@/lib/datos/quirofano/colegiada-tablero";
import { leerColaPiso } from "@/lib/datos/quirofano/programacion";
import { leerPendientesDeTodos } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";
import { leerColaExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { TableroColegiadoConectado } from "./TableroColegiadoConectado";

export const metadata: Metadata = { title: "Colegiada" };

/**
 * La colegiada desde el bloque Quirófano (E4B; quirofano-colegiada.md §1 y §6): el jefe y su
 * suplente de cualquier servicio de la unidad (y el moderador con jefatura) ven todas las salas del
 * hospital con lo de todos los servicios; cargan, mueven, piden cambios y, el moderador, lleva la
 * junta. El tablero llena todo el panel, como «Mi servicio». Los médicos de base y los residentes
 * no la ven (decisión del 11-dic): vuelven a «Mi servicio». `?fecha=AAAA-MM-DD&vista=dia|semana`.
 */
export default function PaginaColegiadaQuirofano({
  searchParams,
}: PageProps<"/quirofano/colegiada">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
          <CargandoPiso titulo="Colegiada" />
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
  const fecha = typeof busqueda.fecha === "string" ? busqueda.fecha : null;
  const vista: VistaTablero | undefined =
    busqueda.vista === "dia" || busqueda.vista === "semana" ? busqueda.vista : undefined;
  const carga = await cargarTableroColegiado(cliente, fecha);
  if (!carga)
    return (
      <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
        <Pantalla titulo="Colegiada" subtitulo="Quirófano">
          <EstadoVacio
            icono="personas"
            titulo="La colegiada aún no está lista"
            descripcion="Cuando el quirófano del hospital esté configurado, aquí verás todas las salas con lo que programa cada servicio."
          />
        </Pantalla>
      </MarcoPiso>
    );
  // La lista de listos: solo la de su servicio (el jefe o su suplente programan a los suyos).
  // Las de su cola ya solicitadas (tras el cierre) salen marcadas «Ya solicitado».
  const [[piso, externa, solicitadas], todas] = await Promise.all([
    carga.tablero.sesion.listos
      ? Promise.all([
          leerColaPiso(cliente),
          leerColaExterna(cliente).catch(() => []),
          leerAgregarPendientes(cliente).catch(() => []),
        ])
      : Promise.resolve([null, null, null] as const),
    // E4K: el moderador ve las pendientes de todos los servicios, solo para consultar.
    carga.tablero.sesion.moderador
      ? leerPendientesDeTodos(cliente).catch(() => null)
      : Promise.resolve(null),
  ]);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien} enVivo={{ yo: null }}>
      <div className="qy-pantalla">
        <TableroColegiadoConectado
          tablero={carga.tablero}
          panel={carga.panel}
          momento={carga.momento}
          huella={carga.huella}
          centro={carga.centro}
          vistaInicial={vista}
          piso={piso}
          externa={externa}
          solicitadas={solicitadas}
          pendientes={todas?.length ? { modo: "todos", grupos: todas } : null}
          inicioBarra={
            <span className="contents md:hidden">
              <PildoraDelMarco />
            </span>
          }
        />
      </div>
    </MarcoPiso>
  );
}
