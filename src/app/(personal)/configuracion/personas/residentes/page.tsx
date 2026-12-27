import type { Metadata } from "next";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { PaginaDelJefe } from "../../_comun/piezas";
import { RelojDelServicio } from "../../../jefatura/_componentes/RelojDelServicio";
import { leerEsperan, leerPersonas } from "../_personas/datos";
import { ListaPersonas } from "../_personas/ListaPersonas";
import { PantallaPersonas } from "../_personas/PantallaPersonas";

const PESTANA = pestanaPersonas("residentes");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * Personas y acceso › Residentes (entrega 2A): la lista angosta y la ficha única de cada persona.
 * `?persona=`: la que se ve en la ficha (escritorio). `?guardia=`: el grupo al que llega la lista.
 */
export default function Pagina({ searchParams }: PageProps<"/configuracion/personas/residentes">) {
  return (
    <PaginaDelJefe activo={PESTANA.href} titulo="Personas y acceso">
      <Contenido busqueda={searchParams} />
    </PaginaDelJefe>
  );
}

async function Contenido({
  busqueda,
}: {
  busqueda: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [lectura, esperan, q] = await Promise.all([
    leerPersonas("residentes"),
    leerEsperan(),
    busqueda,
  ]);
  const pedida = typeof q.persona === "string" ? q.persona : null;
  const seleccion = lectura.personas.some((p) => p.id === pedida) ? pedida : null;
  return (
    <PantallaPersonas actual="residentes" esperan={esperan}>
      <RelojDelServicio>
        <ListaPersonas
          lectura={lectura}
          seleccion={seleccion}
          guardia={lectura.guardias.find((g) => g.id === q.guardia)?.id ?? null}
        />
      </RelojDelServicio>
    </PantallaPersonas>
  );
}
