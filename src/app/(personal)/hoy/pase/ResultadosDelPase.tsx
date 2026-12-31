"use client";

/**
 * Pestaña «Resultados» de la tarjeta del pase (p16; maqueta aprobada): los laboratorios en tabla por
 * toma con su gráfica chica (tocar un renglón abre el histórico de laboratorios, el mismo de la
 * ficha), los estudios y fotos del internamiento (el visor único de siempre) y las valoraciones con
 * su resultado. Todo de lo que la app ya lee (historial, adjuntos e histórico de laboratorios), sin
 * salir del pase. Las imágenes solo se piden en la tarjeta visible, como la evidencia (n2).
 */
import { useMemo, useState } from "react";
import { clases, Icono } from "@/componentes/ui";
import { Miniatura, VisorFotos } from "@/componentes/censo/fotos/Galeria";
import { ProveedorImagenes } from "@/componentes/censo/fotos/imagenes";
import {
  estadoRenglon,
  textoAdjunto,
  textoPendiente,
  textoResultado,
  type RenglonHistorial,
} from "@/lib/dominio/censo";
import { cuadrosDeFotos } from "@/lib/dominio/evolucion-fotos";
import { armarHistorico, type ClaveParametro } from "@/lib/dominio/historico-labs";
import { encabezadoToma, puntosSerie, tablaDeTomas } from "@/lib/dominio/pase/resultados";
import { usePiso } from "../../_piso/contexto";
import { DetallePendiente } from "../../_piso/HistorialPendientes";
import { AnotadosComoTexto } from "../../_piso/TextosDeLaboratorio";
import { useHistorialPase } from "./datos-historial";

const ROTULO =
  "flex items-baseline justify-between gap-2 text-leyenda-2 font-bold tracking-[0.05em] text-texto-terciario uppercase";

export function SeccionResultados({
  estanciaId,
  paciente,
  compacto,
  actual,
  hoy,
  diaPared,
  zona,
  alGrafica,
}: {
  estanciaId: string;
  paciente: string;
  /**
   * En la columna de la computadora: tres tomas, sin estudios ni valoraciones (van en el historial
   * de al lado).
   */
  compacto: boolean;
  actual: boolean;
  /** Día de guardia, para «hoy» y «ayer» de las fotos. */
  hoy: string;
  /** Día de pared de hoy en la zona de la unidad, para los encabezados de las tomas. */
  diaPared: string;
  zona: string | null;
  alGrafica: (clave: ClaveParametro | null) => void;
}) {
  const piso = usePiso();
  const { datos, error, cargando, releer } = useHistorialPase(estanciaId);
  const [visor, setVisor] = useState<string | null>(null);
  const [elegido, setElegido] = useState<RenglonHistorial | null>(null);
  const tabla = useMemo(
    () =>
      datos?.labs
        ? tablaDeTomas(armarHistorico(datos.labs), piso.configLabs.pase, compacto ? 3 : 4)
        : null,
    [datos, piso.configLabs.pase, compacto],
  );
  const estudios = useMemo(
    () =>
      (datos?.adjuntos ?? [])
        .filter((a) => !a.anulado_en)
        .sort((a, b) => (b.subido_en ?? b.creado_en).localeCompare(a.subido_en ?? a.creado_en)),
    [datos],
  );
  const cuadros = useMemo(
    () =>
      cuadrosDeFotos(estudios, { hoy, zona }).map((c) => ({
        ...c,
        arriba: textoAdjunto(c.adjunto),
      })),
    [estudios, hoy, zona],
  );
  const valoraciones = useMemo(
    () =>
      [...(datos?.historial?.protocolo ?? []), ...(datos?.historial?.otros ?? [])]
        .filter(
          (r, i, xs) =>
            (r.tipo === "vpo" || r.tipo === "vpa" || r.tipo === "interconsulta") &&
            r.estado !== "abierto" &&
            estadoRenglon(r) !== "anulado" &&
            xs.findIndex((y) => y.id === r.id) === i,
        )
        .sort((a, b) => Date.parse(b.cerrado_en ?? "") - Date.parse(a.cerrado_en ?? "")),
    [datos],
  );

  if (!datos)
    return (
      <EstadoLectura cargando={cargando} error={error} alReintentar={releer} que="los resultados" />
    );

  return (
    <div data-seccion-resultados="" className="flex flex-col gap-2.5">
      <div className={ROTULO}>
        <span>Laboratorios por toma</span>
        <button
          type="button"
          tabIndex={actual ? 0 : -1}
          onClick={() => alGrafica(null)}
          className="boton-resorte text-pie font-semibold tracking-normal text-acento normal-case"
        >
          Gráfica
        </button>
      </div>
      {!tabla || tabla.filas.length === 0 ? (
        <p className="py-1 text-subencabezado text-texto-secundario">
          Sin laboratorios en esta estancia.
        </p>
      ) : (
        <>
          <div className="-mx-1 overflow-x-auto px-1">
            <table data-tabla-labs="" className="w-full border-collapse text-subencabezado">
              <thead>
                <tr>
                  <th className="py-1 pr-1 text-left text-leyenda-2 font-semibold text-texto-terciario">
                    Lab
                  </th>
                  {tabla.tomas.map((t) => {
                    const e = encabezadoToma(t, diaPared, zona);
                    return (
                      <th
                        key={t.id}
                        className="px-1 py-1 text-right text-leyenda-2 leading-tight font-semibold whitespace-nowrap text-texto-terciario"
                      >
                        {e.dia}
                        {e.hora ? (
                          <>
                            <br />
                            {e.hora}
                          </>
                        ) : null}
                      </th>
                    );
                  })}
                  <th className="w-14" aria-label="Tendencia" />
                </tr>
              </thead>
              <tbody>
                {tabla.filas.map((f) => {
                  const puntos = puntosSerie(f.serie, 54, 20);
                  return (
                    <tr
                      key={f.id}
                      data-fila-lab={f.clave ?? f.nombre}
                      onClick={() => alGrafica(f.clave)}
                      className="cursor-pointer border-t-[0.5px] border-separador hover:bg-relleno"
                    >
                      <td className="h-[38px] pr-1 font-semibold whitespace-nowrap text-texto">
                        <button
                          type="button"
                          tabIndex={actual ? 0 : -1}
                          aria-label={`${f.nombre}: ver su gráfica`}
                          onClick={(e) => {
                            e.stopPropagation();
                            alGrafica(f.clave);
                          }}
                          className="text-left"
                        >
                          {f.nombre}
                        </button>
                      </td>
                      {f.celdas.map((c, i) => (
                        <td
                          key={tabla.tomas[i].id}
                          data-fuera={c?.fuera ? "" : undefined}
                          className={clases(
                            "px-1 text-right whitespace-nowrap tabular-nums",
                            c?.fuera ? "font-bold text-rojo-texto" : "text-texto",
                            !c && "text-texto-terciario",
                          )}
                        >
                          {c?.texto ?? "—"}
                        </td>
                      ))}
                      <td className="w-14 pl-1">
                        {puntos ? (
                          <svg width="54" height="20" viewBox="0 0 54 20" aria-hidden="true">
                            <polyline
                              points={puntos}
                              fill="none"
                              strokeWidth="1.6"
                              strokeLinejoin="round"
                              className={f.ultimoFuera ? "stroke-rojo" : "stroke-acento"}
                            />
                          </svg>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-pie text-texto-terciario">
            {tabla.total} {tabla.total === 1 ? "toma" : "tomas"} en el internamiento · toca un
            renglón para su gráfica
          </p>
        </>
      )}

      {datos.labs ? (
        <AnotadosComoTexto
          estanciaId={estanciaId}
          textos={datos.labs.en_texto ?? []}
          ingresoEn={datos.labs.ingreso_en}
          paciente={paciente}
          alCambiar={releer}
          soloVer={datos.labs.egreso_en !== null}
          enfocable={actual}
        />
      ) : null}

      {!compacto ? (
        <ProveedorImagenes activo={actual}>
          <div className={clases(ROTULO, "mt-1.5")}>
            <span>Estudios y fotos · {estudios.length}</span>
          </div>
          {estudios.length === 0 ? (
            <p className="py-1 text-subencabezado text-texto-secundario">
              Sin estudios ni fotos en esta estancia.
            </p>
          ) : (
            <div
              data-estudios-pase=""
              className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2"
            >
              {estudios.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  tabIndex={actual ? 0 : -1}
                  onClick={() => setVisor(a.id)}
                  aria-label={`Ver: ${textoAdjunto(a)}`}
                  className="boton-resorte flex min-w-0 flex-col text-left"
                >
                  {actual ? (
                    <Miniatura adjunto={a} className="aspect-[4/3] w-full rounded-[10px]" />
                  ) : (
                    <span className="block aspect-[4/3] w-full rounded-[10px] bg-relleno" />
                  )}
                  <small className="mt-1 block truncate text-leyenda-2 font-semibold text-texto-secundario">
                    {textoAdjunto(a)}
                  </small>
                </button>
              ))}
            </div>
          )}
          <VisorFotos
            cuadros={cuadros}
            abierto={visor}
            alCerrar={() => setVisor(null)}
            alCambiar={setVisor}
            esJefe={piso.esJefe}
            alAnular={releer}
            nombre={`Estudios de ${paciente}`}
          />
        </ProveedorImagenes>
      ) : null}

      {/* En la columna de la computadora las valoraciones van en el historial de al lado. */}
      {valoraciones.length && !compacto ? (
        <>
          <div className={clases(ROTULO, "mt-1.5")}>
            <span>Valoraciones · {valoraciones.length}</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {valoraciones.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  tabIndex={actual ? 0 : -1}
                  onClick={() => setElegido(r)}
                  className="boton-resorte grid w-full grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5 rounded-xl bg-superficie-hundida px-2.5 py-2 text-left"
                >
                  <span className="inline-flex size-8 items-center justify-center rounded-[9px] bg-naranja-suave text-naranja-texto">
                    <Icono nombre="estetoscopio" tamano={16} grosor={1.9} />
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate text-subencabezado font-semibold text-texto">
                      {textoPendiente(r)}
                    </b>
                    <small className="block truncate text-pie text-texto-secundario">
                      {textoResultado(r) ??
                        (estadoRenglon(r) === "no_aplica" ? "No aplica" : "Hecho")}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <DetallePendiente
        r={elegido}
        alCerrar={() => setElegido(null)}
        estanciaId={estanciaId}
        paciente={paciente}
        alCambiar={releer}
        reloj={{ hoy, zona }}
      />
    </div>
  );
}

/** Mientras llega la lectura, o si falló (con «Reintentar»). */
export function EstadoLectura({
  cargando,
  error,
  alReintentar,
  que,
}: {
  cargando: boolean;
  error: string | null;
  alReintentar: () => void;
  que: string;
}) {
  if (error)
    return (
      <div role="alert" className="flex flex-col items-start gap-1 py-2 text-subencabezado">
        <span className="text-texto-secundario">
          No se pudieron leer {que}. {error}
        </span>
        <button
          type="button"
          onClick={alReintentar}
          className="boton-resorte text-subencabezado font-semibold text-acento"
        >
          Reintentar
        </button>
      </div>
    );
  return (
    <p
      role="status"
      data-cargando-historial={cargando ? "" : undefined}
      className="py-2 text-subencabezado text-texto-secundario"
    >
      Cargando {que}…
    </p>
  );
}
