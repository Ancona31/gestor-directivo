import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import type { VistaTablero } from "@/componentes/quirofano";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  leerColaExterna,
  leerColaPiso,
  leerTableroServicio,
} from "@/lib/datos/quirofano/programacion";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { TableroConectado } from "./TableroConectado";

export const metadata: Metadata = { title: "Quirófano" };

/** Lo que se lee de una vez: hasta 62 días (lo que admite la base), desde el lunes o el día 1. */
const RANGO_DIAS = 62;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const VISTAS: readonly VistaTablero[] = ["dia", "semana", "mes"];

/**
 * Quirófano · Mi servicio (plan técnico §4.1; quirofano-servicio.md §3–§6): la cola «Por programar»
 * (Piso, Consulta externa, Suspendidas) y el tablero Día | Semana | Mes con las salas y SOLO las
 * cirugías del servicio (las suyas en sala colegiada, aparte). Jefe y suplente programan y mueven;
 * médicos de base y residentes ven. `?vista=dia|semana|mes&fecha=AAAA-MM-DD` abre ahí.
 */
export default function PaginaQuirofano({ searchParams }: PageProps<"/quirofano">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO} quien={null}>
          <CargandoPiso titulo="Mi servicio" />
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
  const vistaPedida = typeof busqueda.vista === "string" ? busqueda.vista : "";
  const vista = (VISTAS as readonly string[]).includes(vistaPedida)
    ? (vistaPedida as VistaTablero)
    : undefined;
  const fechaPedida =
    typeof busqueda.fecha === "string" && FECHA.test(busqueda.fecha) ? busqueda.fecha : null;

  // «Hoy» de la unidad lo da la base; primero una lectura corta para saberlo.
  const { data: hoyBd } = await cliente.schema("app").rpc("tablero_servicio", {
    p_desde: "2000-01-01",
    p_hasta: "2000-01-01",
  });
  const hoy = (hoyBd as { hoy?: string } | null)?.hoy ?? null;
  if (!hoy) return <SinQuirofano quien={quien} />;
  const centro = fechaPedida ?? sumarDias(hoy, 1);
  const desde = [lunesDe(centro), inicioDeMes(centro)].sort()[0];
  const hasta = sumarDias(desde, RANGO_DIAS);
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const { data: huella } = await cliente
    .schema("app")
    .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
  const [tablero, piso, externa] = await Promise.all([
    leerTableroServicio(cliente, desde, hasta),
    leerColaPiso(cliente),
    leerColaExterna(cliente),
  ]);
  if (!tablero || !tablero.servicio_hospital) return <SinQuirofano quien={quien} />;
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien} enVivo={{ yo: null }}>
      <Pantalla titulo="Mi servicio" subtitulo="Quirófano" ancho="amplio">
        <TableroConectado
          tablero={tablero}
          piso={piso}
          externa={externa}
          huella={typeof huella === "string" ? huella : null}
          fechaInicial={centro}
          vistaInicial={vista}
        />
      </Pantalla>
    </MarcoPiso>
  );
}

function SinQuirofano({ quien }: { quien: Awaited<ReturnType<typeof leerQuien>> }) {
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      <Pantalla titulo="Mi servicio" subtitulo="Quirófano">
        <EstadoVacio
          icono="bisturi"
          titulo="Todavía no hay cirugías que mostrar"
          descripcion="Aquí verás las salas, los turnos y las cirugías de tu servicio en cuanto el quirófano del hospital esté listo."
        />
      </Pantalla>
    </MarcoPiso>
  );
}
