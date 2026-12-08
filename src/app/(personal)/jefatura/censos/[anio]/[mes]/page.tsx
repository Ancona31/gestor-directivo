import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { clases, clasesBoton, FilaLista, Icono, Lista, Pantalla } from "@/componentes/ui";
import type { CopiaDeCenso } from "@/lib/datos/censo/historial";
import { diaDeGuardiaEn } from "@/lib/dominio/corte-guardia";
import {
  diaEnPalabras,
  diasDelMes,
  mesEnPalabras,
  RUTA_CENSOS_ANTERIORES,
  rutaDelDia,
  rutaDelZipDelMes,
  textoDeToma,
} from "@/lib/dominio/historial-censos";
import { plural } from "../../../../_piso/formato";
import { FallaLectura } from "../../../_componentes/FallaLectura";
import { CargandoPantalla, EsperaDeRuta, MarcoJefatura } from "../../../_componentes/MarcoJefatura";
import { leerHistorial } from "../../datos";

export const metadata: Metadata = { title: "Censos anteriores" };

const VOLVER = { href: RUTA_CENSOS_ANTERIORES, etiqueta: "Censos anteriores" };

/** Año y mes de la ruta (/jefatura/censos/2026/12); null si no es una fecha. */
function mesDeRuta(anio: string, mes: string): { anio: number; mes: number } | null {
  if (!/^\d{4}$/.test(anio) || !/^\d{2}$/.test(mes)) return null;
  const a = Number(anio);
  const m = Number(mes);
  return m >= 1 && m <= 12 ? { anio: a, mes: m } : null;
}

/**
 * Los días de un mes del historial de censos (0680): cada día desde que empezó el historial hasta
 * hoy, con la hora en que se tomó su copia y cuántos pacientes tenía. Un toque abre el censo de ese
 * día. Los días sin copia (la tarea no corrió) se ven, atenuados y sin enlace.
 *
 * «Exportar el mes» (m1, 0691): baja un ZIP con un PDF por día y queda registrado (lo que luego deja
 * depurarlo).
 */
export default function PaginaMesDeCensos({ params }: PageProps<"/jefatura/censos/[anio]/[mes]">) {
  return (
    // Ruta con parámetros: el marco (que lee la ruta) espera dentro de un Suspense propio.
    <Suspense fallback={<EsperaDeRuta />}>
      <MarcoJefatura activo={RUTA_CENSOS_ANTERIORES}>
        <Suspense fallback={<CargandoPantalla titulo="Censos anteriores" />}>
          <Contenido params={params} />
        </Suspense>
      </MarcoJefatura>
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ anio: string; mes: string }> }) {
  const p = await params;
  const elegido = mesDeRuta(p.anio, p.mes);
  if (!elegido) notFound();
  const titulo = mesEnPalabras(elegido.anio, elegido.mes);
  let copias: CopiaDeCenso[] | null = null;
  try {
    copias = await leerHistorial();
  } catch (e) {
    unstable_rethrow(e);
  }
  if (!copias)
    return (
      <Pantalla titulo={titulo} volver={VOLVER}>
        <FallaLectura que="el historial de censos" className="px-4" />
      </Pantalla>
    );
  const primera = copias.at(-1) ?? null;
  const hoy = diaDeGuardiaEn(new Date(), copias[0]?.zonaHoraria);
  const dias = diasDelMes(elegido.anio, elegido.mes, copias, hoy, primera?.fecha ?? null);
  if (!dias.length) notFound();
  const conCopia = dias.filter((d) => d.copia).length;
  return (
    <Pantalla
      titulo={titulo}
      volver={VOLVER}
      subtitulo={`${plural(conCopia, "censo guardado", "censos guardados")}. Toca un día para verlo.`}
    >
      <div className="flex flex-col gap-4 pb-8" data-historial-mes={`${p.anio}-${p.mes}`}>
        {conCopia ? (
          <div className="flex flex-col gap-1.5 px-1 sm:flex-row sm:items-center sm:gap-3">
            <a
              href={rutaDelZipDelMes(elegido.anio, elegido.mes)}
              download
              data-exportar-mes={`${p.anio}-${p.mes}`}
              className={clasesBoton({ variante: "tintado", ancho: "movil" })}
            >
              <Icono nombre="compartir" tamano={17} grosor={2.2} />
              Exportar el mes (ZIP)
            </a>
            <span className="text-pie text-texto-secundario">
              Un PDF por día. Puede tardar un minuto.
            </span>
          </div>
        ) : null}
        <Lista aria-label={`Días de ${titulo}`}>
          {dias.map(({ fecha, copia }) =>
            copia ? (
              <FilaLista
                key={fecha}
                href={rutaDelDia(fecha)}
                titulo={<span data-dia-con-censo={fecha}>{diaEnPalabras(fecha)}</span>}
                detalle={`${textoDeToma(copia)} · ${plural(copia.pacientes, "paciente", "pacientes")}`}
              />
            ) : (
              <li
                key={fecha}
                data-dia-sin-censo={fecha}
                className={clases(
                  "relative flex min-h-fila items-center gap-3 px-4 py-[11px] escritorio:min-h-12 escritorio:px-3.5",
                  "after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-cuerpo text-texto-terciario escritorio:text-subencabezado">
                    {diaEnPalabras(fecha)}
                  </span>
                  <span className="text-subencabezado text-texto-terciario escritorio:text-pie">
                    {fecha === hoy ? "Todavía no se toma: se toma a las 7:00" : "Sin copia"}
                  </span>
                </span>
              </li>
            ),
          )}
        </Lista>
      </div>
    </Pantalla>
  );
}
