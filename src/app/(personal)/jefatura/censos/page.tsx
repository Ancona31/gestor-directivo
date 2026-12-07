import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import type { CopiaDeCenso } from "@/lib/datos/censo/historial";
import {
  agruparPorAnio,
  fechaEnPalabras,
  MESES,
  RUTA_CENSOS_ANTERIORES,
  rutaDelMes,
} from "@/lib/dominio/historial-censos";
import { RUTA_INICIO_JEFE } from "@/lib/navegacion/bloques";
import { plural } from "../../_piso/formato";
import { FallaLectura } from "../_componentes/FallaLectura";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerHistorial } from "./datos";

export const metadata: Metadata = { title: "Censos anteriores" };

const VOLVER = { href: RUTA_INICIO_JEFE, etiqueta: "Inicio", soloTelefono: true };

/**
 * Censos anteriores (Ángel, 6 dic; 0680): el historial de censos por día, ordenado por año, mes y
 * día. Aquí, los años (el más reciente arriba) y en cada uno sus meses con cuántos censos guarda;
 * un toque lleva a los días del mes y otro al censo de ese día. Solo el jefe del servicio.
 */
export default function PaginaCensosAnteriores() {
  return (
    <MarcoJefatura activo={RUTA_CENSOS_ANTERIORES}>
      <Suspense fallback={<CargandoPantalla titulo="Censos anteriores" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

function mayuscula(texto: string): string {
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
}

async function Contenido() {
  let copias: CopiaDeCenso[] | null = null;
  try {
    copias = await leerHistorial();
  } catch (e) {
    unstable_rethrow(e);
  }
  if (!copias)
    return (
      <Pantalla titulo="Censos anteriores" volver={VOLVER}>
        <FallaLectura que="el historial de censos" className="px-4" />
      </Pantalla>
    );
  const anios = agruparPorAnio(copias);
  const primera = copias.at(-1) ?? null;
  return (
    <Pantalla
      titulo="Censos anteriores"
      volver={VOLVER}
      subtitulo="Una copia del censo de cada día, tomada a las 7:00. No se modifica."
    >
      <div className="flex flex-col gap-6 pb-8" data-historial-censos="">
        {anios.length ? (
          anios.map((a) => (
            <Lista
              key={a.anio}
              titulo={String(a.anio)}
              aria-label={`Censos de ${a.anio}`}
              accion={
                <span className="text-pie text-texto-secundario tabular-nums">
                  {plural(a.copias, "censo", "censos")}
                </span>
              }
            >
              {a.meses.map((m) => (
                <FilaLista
                  key={m.mes}
                  href={rutaDelMes(m.anio, m.mes)}
                  icono="calendario"
                  colorIcono="turquesa"
                  titulo={mayuscula(MESES[m.mes - 1])}
                  valor={plural(m.copias, "censo", "censos")}
                  etiqueta={`${mayuscula(MESES[m.mes - 1])} de ${m.anio}: ${plural(m.copias, "censo", "censos")}`}
                />
              ))}
            </Lista>
          ))
        ) : (
          <EstadoVacio
            icono="calendario"
            titulo="Aún no hay censos guardados"
            descripcion="Cada día a las 7:00 se guarda una copia del censo del servicio. La primera aparecerá aquí en cuanto se tome."
          />
        )}
        {primera ? (
          <p className="px-4 text-pie text-texto-secundario" data-historial-inicio={primera.fecha}>
            El historial empieza el {fechaEnPalabras(primera.fecha)}: los días anteriores no se
            guardaron. Cada copia guarda el censo como estaba a esa hora y no cambia aunque los
            pacientes cambien después.
          </p>
        ) : null}
      </div>
    </Pantalla>
  );
}
