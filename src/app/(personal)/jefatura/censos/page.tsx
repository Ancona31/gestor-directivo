import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import type { CopiaDeCenso, Depuracion } from "@/lib/datos/censo/historial";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  agruparPorAnio,
  fechaEnPalabras,
  horaEnZona,
  MESES,
  partesDeFecha,
  RUTA_CENSOS_ANTERIORES,
  rutaDelMes,
  textoExportado,
  textoTamano,
  type Almacenamiento,
  type MesDelArchivo,
} from "@/lib/dominio/historial-censos";
import { RUTA_INICIO_JEFE } from "@/lib/navegacion/bloques";
import { plural } from "../../_piso/formato";
import { FallaLectura } from "../_componentes/FallaLectura";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { ArchivoDeCensos } from "./ArchivoDeCensos";
import { leerArchivo, leerHistorial } from "./datos";
import { Medidor } from "./Medidor";

export const metadata: Metadata = { title: "Censos anteriores" };

const VOLVER = { href: RUTA_INICIO_JEFE, etiqueta: "Inicio", soloTelefono: true };

/**
 * Censos anteriores (Ángel, 6 dic; 0680): el historial de censos por día, ordenado por año, mes y
 * día. Aquí, los años (el más reciente arriba) y en cada uno sus meses con cuántos censos guarda;
 * un toque lleva a los días del mes y otro al censo de ese día. Solo el jefe del servicio.
 *
 * m1 (0691; Ángel, 8 dic): arriba, el medidor del archivo contra su límite (avisa al 80 % y al
 * 100 %, sin dejar de tomar la copia); cada mes dice si ya se exportó; «Exportar» (un mes o un año
 * en ZIP) y «Depurar almacenamiento» (con candados), y abajo el registro de lo depurado.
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
  let almacenamiento: Almacenamiento | null = null;
  let meses: MesDelArchivo[] = [];
  let depuraciones: Depuracion[] = [];
  try {
    const [c, archivo] = await Promise.all([
      leerHistorial(),
      leerArchivo().catch((e: unknown) => {
        unstable_rethrow(e);
        return null;
      }),
    ]);
    copias = c;
    almacenamiento = archivo?.almacenamiento ?? null;
    meses = archivo?.meses ?? [];
    depuraciones = archivo?.depuraciones ?? [];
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
  const delMes = new Map(meses.map((m) => [`${m.anio}-${m.mes}`, m]));
  return (
    <Pantalla
      titulo="Censos anteriores"
      volver={VOLVER}
      subtitulo="Una copia del censo de cada día, tomada a las 7:00. No se modifica."
    >
      <div className="flex flex-col gap-6 pb-8" data-historial-censos="">
        {almacenamiento ? <Medidor a={almacenamiento} /> : null}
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
                  detalle={(() => {
                    const a = delMes.get(`${m.anio}-${m.mes}`);
                    return a ? (
                      <span data-mes-exportado={a.exportadas >= a.copias ? "si" : "no"}>
                        {textoExportado(a)}
                      </span>
                    ) : undefined;
                  })()}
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
        {copias.length || depuraciones.length ? (
          <ArchivoDeCensos meses={meses} almacenamiento={almacenamiento} />
        ) : null}
        {depuraciones.length ? (
          <Depuraciones lista={depuraciones} zona={copias[0]?.zonaHoraria ?? null} />
        ) : null}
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

/** Registro permanente de lo depurado (0691): qué periodo, cuántos censos, quién y cuándo. */
function Depuraciones({ lista, zona }: { lista: Depuracion[]; zona: string | null }) {
  return (
    <Lista
      titulo="Depurado"
      pie="Registro permanente: no se borra. Esos censos solo existen en los archivos que se exportaron."
      aria-label="Depuraciones"
    >
      {lista.map((d) => {
        const { anio, mes } = partesDeFecha(d.desde);
        const periodo =
          d.tipo === "anio" ? String(anio) : `${mayuscula(MESES[mes - 1])} de ${anio}`;
        return (
          <FilaLista
            key={d.id}
            icono="basura"
            colorIcono="gris"
            titulo={<span data-depuracion={`${d.desde}/${d.hasta}`}>{periodo}</span>}
            valor={`${plural(d.copias, "censo", "censos")} · ${textoTamano(d.bytes)}`}
            detalle={`Depuró ${d.persona} el ${fechaEnPalabras(paredEnZona(new Date(d.en), zona).slice(0, 10))}, ${horaEnZona(d.en, zona ?? "")}`}
          />
        );
      })}
    </Lista>
  );
}
