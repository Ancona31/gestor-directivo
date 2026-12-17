import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { VistaTablero } from "@/componentes/quirofano";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { cargarTableroColegiado } from "@/lib/datos/quirofano/colegiada-tablero";
import { leerPendientesDelTablero } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";
import { TableroColegiadoConectado } from "../../quirofano/colegiada/TableroColegiadoConectado";
import "@/componentes/quirofano/colegiada.css";

export const metadata: Metadata = { title: "Tablero colegiado" };

/**
 * El tablero colegiado para la gente de la colegiada (nombre y PIN) y el moderador sin jefatura
 * (E4B): la misma pantalla del bloque Quirófano, a pantalla completa, con «‹» de vuelta a su
 * pantalla de la colegiada. Todos ven todo de cada cirugía; quién carga, mueve o pide cambios lo
 * decide la base (fase del ciclo, servicio, moderador). `?fecha=AAAA-MM-DD&vista=dia|semana`.
 */
export default function PaginaTableroColegiado({ searchParams }: PageProps<"/colegiada/tablero">) {
  return (
    <main className="qc-pantalla">
      <Suspense
        fallback={
          <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando el tablero" />
        }
      >
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ cliente, contexto }, busqueda] = await Promise.all([
    exigirGrupo(["colegiada_medico", "colegiada_asistente", "moderador", "jefe"]),
    searchParams,
  ]);
  const fecha = typeof busqueda.fecha === "string" ? busqueda.fecha : null;
  const vista: VistaTablero | undefined =
    busqueda.vista === "dia" || busqueda.vista === "semana" ? busqueda.vista : undefined;
  const [carga, pendientes] = await Promise.all([
    cargarTableroColegiado(cliente, fecha),
    // E4K: las pendientes de su servicio (médico de la colegiada) o de todos (moderador, consulta).
    leerPendientesDelTablero(cliente, contexto),
  ]);
  if (!carga)
    return (
      <EstadoVacio
        icono="personas"
        titulo="La colegiada aún no está lista"
        descripcion="Cuando el quirófano del hospital esté configurado, aquí verás todas las salas con lo que programa cada servicio."
      />
    );
  return (
    <TableroColegiadoConectado
      tablero={carga.tablero}
      panel={carga.panel}
      momento={carga.momento}
      huella={carga.huella}
      centro={carga.centro}
      vistaInicial={vista}
      pendientes={pendientes}
      pendienteInicial={typeof busqueda.pendiente === "string" ? busqueda.pendiente : null}
      cajonPendientesInicial={busqueda.pendientes === "1"}
      titulo="Tablero colegiado"
      inicioBarra={
        <EnlaceTransicion
          href={RUTA_COLEGIADA}
          transicion="volver"
          className="qc-volver"
          aria-label="Volver a la colegiada"
          data-pista="Volver"
        >
          <Icono nombre="chevron-derecha" tamano={17} className="rotate-180" />
        </EnlaceTransicion>
      }
    />
  );
}
