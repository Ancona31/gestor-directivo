"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Boton,
  clases,
  ControlSegmentado,
  Hoja,
  Icono,
  IndicadorActividad,
  Interruptor,
} from "@/componentes/ui";
import type { EstiloImpresoGuardado } from "@/lib/datos/censo/estilo-impreso";
import {
  COLORES,
  ESTILOS,
  FILAS,
  filasDePestana,
  ETIQUETA_COLOR,
  ETIQUETA_COLUMNAS,
  ETIQUETA_ESTILO,
  ETIQUETA_FILAS,
  ETIQUETA_PAPEL,
  ETIQUETA_TAMANO,
  MEDIDA_PAPEL,
  mismoEstilo,
  PAPEL_EN_EL_DIALOGO,
  PAPELES,
  PREAJUSTES_COLUMNAS,
  TAMANOS,
  textoPacientesImpreso,
  type EstiloImpreso,
  type FilasImpreso,
  type FilasPorPestana,
  type OpcionesImpreso,
} from "@/lib/dominio/censo/opciones-impreso";
import { AvisoPapel } from "../_piso/AvisoPapel";
import { usePiso } from "../_piso/contexto";
import { guardarEstiloImpresoAccion, guardarFilasImpresoAccion } from "./acciones-vista";
import {
  descargar,
  entregaPara,
  hayVisorPDF,
  pedirVistaPrevia,
  puedeCompartir,
  type PresentacionImpreso,
  type VistaPrevia,
} from "./imprimir";

/**
 * «Imprimir» del censo (entrevista del 2 dic, puntos 34–37): siempre abre esta hoja (ventana en
 * escritorio) con la VISTA PREVIA del PDF real que genera el servidor con las opciones elegidas, y un
 * solo botón relleno «Imprimir»: sin cambiar nada, dos toques en total. Dice siempre cuántos
 * pacientes salen («30 de 30» / «8 de 30 · filtrado») y cuántas hojas.
 *
 * Opciones, todas preajustes (sin deslizadores ni valores libres): estilo, color o escala de grises,
 * columnas («Como en pantalla» o un preajuste solo para ese papel), aplicar o no los filtros (solo
 * si hay) y tamaño. Abre con la última elección de quien imprime o, si no tiene, con la de la
 * jefatura; «Como la jefatura» la restablece. Cada cambio pide otro PDF (cancela el anterior) y
 * mientras llega, la vista previa anterior se atenúa con un indicador.
 *
 * Sin visor de PDF en el navegador (algunos navegadores, el «headless shell» del CI) la vista previa
 * lo dice y el botón principal descarga el PDF, como hacía la pestaña del impreso.
 */
export function useModalImprimir({
  presentacion,
  hayFiltros,
  estilo,
}: {
  presentacion: PresentacionImpreso;
  /** La pantalla tiene algún filtro: solo entonces aparece «Aplicar filtros». */
  hayFiltros: boolean;
  estilo: EstiloImpresoGuardado;
}) {
  const piso = usePiso();
  const [abierto, setAbierto] = useState(false);
  const [pantalla, setPantalla] = useState<"escritorio" | "telefono">("escritorio");
  const [opciones, setOpciones] = useState<OpcionesImpreso>(() => ({
    ...(estilo.mio ?? estilo.servicio),
    columnas: "pantalla",
    filtros: true,
    anexoRecomendaciones: true,
  }));
  const [vista, setVista] = useState<(VistaPrevia & { url: string }) | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const control = useRef<AbortController | null>(null);
  const presentacionActual = useRef(presentacion);
  useEffect(() => {
    presentacionActual.current = presentacion;
  }, [presentacion]);
  // «Filas» (3 dic, punto 3): lo último de la persona en cada pestaña; si no, «Como en pantalla»
  // en «Mi vista» y «Por grupos» en la oficial. No es de la jefatura.
  const [filasElegidas, setFilasElegidas] = useState<FilasPorPestana>(() => estilo.filas ?? {});
  const filasActuales = useRef(filasElegidas);
  const filas = filasDePestana(presentacion.pestana, filasElegidas);
  const marco = useRef<HTMLIFrameElement>(null);

  // La URL del PDF vive lo que la vista previa: se libera al cambiarla o al salir del censo.
  const urlActual = useRef<string | null>(null);
  useEffect(
    () => () => {
      control.current?.abort();
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    },
    [],
  );

  const generar = useCallback(async (o: OpcionesImpreso) => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    setCargando(true);
    setError(null);
    try {
      const conFilas: OpcionesImpreso = {
        ...o,
        filas: o.filas ?? filasDePestana(presentacionActual.current.pestana, filasActuales.current),
      };
      const v = await pedirVistaPrevia(presentacionActual.current, conFilas, c.signal);
      if (c.signal.aborted) return;
      const url = URL.createObjectURL(v.blob);
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
      urlActual.current = url;
      setVista({ ...v, url });
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      setError(
        e instanceof TypeError
          ? "Revisa la conexión y vuelve a intentarlo."
          : e instanceof Error
            ? e.message
            : "No se pudo generar el censo.",
      );
    } finally {
      if (control.current === c) setCargando(false);
    }
  }, []);

  const abrir = useCallback(
    (donde: "escritorio" | "telefono") => {
      setPantalla(donde);
      setAbierto(true);
      void generar(opciones);
    },
    [generar, opciones],
  );

  const cerrar = useCallback(() => {
    control.current?.abort();
    setCargando(false);
    setAbierto(false);
  }, []);

  const cambiar = (cambio: Partial<OpcionesImpreso>) => {
    const nuevas = { ...opciones, ...cambio };
    setOpciones(nuevas);
    void generar(nuevas);
    // Estilo, color o tamaño: la app recuerda la última elección de cada quien (0360).
    if (
      estilo.editable &&
      ("estilo" in cambio || "color" in cambio || "tamano" in cambio || "papel" in cambio) &&
      !mismoEstilo(nuevas, opciones)
    ) {
      const propio: EstiloImpreso = {
        estilo: nuevas.estilo,
        color: nuevas.color,
        tamano: nuevas.tamano,
        papel: nuevas.papel,
      };
      void guardarEstiloImpresoAccion(mismoEstilo(propio, estilo.servicio) ? null : propio);
    }
  };

  const cambiarFilas = (v: FilasImpreso) => {
    const nuevas = { ...filasElegidas, [presentacion.pestana]: v };
    filasActuales.current = nuevas;
    setFilasElegidas(nuevas);
    void generar({ ...opciones, filas: v });
    if (estilo.editable) void guardarFilasImpresoAccion(nuevas);
  };

  const comoLaJefatura = () => {
    const nuevas: OpcionesImpreso = {
      ...opciones,
      ...estilo.servicio,
      columnas: "pantalla",
    };
    setOpciones(nuevas);
    // Las filas vuelven a lo de cada pestaña.
    filasActuales.current = {};
    setFilasElegidas({});
    void generar(nuevas);
    if (estilo.editable) {
      void guardarEstiloImpresoAccion(null);
      void guardarFilasImpresoAccion(null);
    }
  };

  const visor = abierto && hayVisorPDF();
  const entregar = async () => {
    if (!vista) return;
    const archivo = new File([vista.blob], vista.nombre, { type: "application/pdf" });
    const entrega = entregaPara(
      pantalla,
      pantalla === "telefono" && puedeCompartir(archivo),
      visor,
    );
    if (entrega === "imprimir") {
      try {
        marco.current?.contentWindow?.focus();
        marco.current?.contentWindow?.print();
      } catch {
        descargar(vista.url, vista.nombre);
      }
      return;
    }
    if (entrega === "compartir") {
      try {
        await navigator.share({ files: [archivo], title: vista.nombre });
        piso.avisar({ titulo: "Censo listo", icono: "imprimir", tono: "verde" });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        descargar(vista.url, vista.nombre);
      }
      return;
    }
    descargar(vista.url, vista.nombre);
    piso.avisar({
      titulo: "Censo descargado",
      mensaje: vista.nombre,
      icono: "imprimir",
      tono: "verde",
    });
  };

  const distintoDeJefatura =
    !mismoEstilo(opciones, estilo.servicio) ||
    opciones.columnas !== "pantalla" ||
    filas !== filasDePestana(presentacion.pestana, null);
  const etiquetaPrincipal = visor || pantalla === "telefono" ? "Imprimir" : "Descargar";

  const resumen = vista ? (
    <p
      className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-subencabezado text-texto"
      aria-live="polite"
      data-resumen-impreso=""
    >
      <span>
        <span className="text-texto-secundario">Pacientes </span>
        <span className="font-semibold tabular-nums" data-pacientes-impreso="">
          {textoPacientesImpreso(vista.pacientes, vista.total)}
        </span>
      </span>
      <span>
        <span className="text-texto-secundario">Hojas </span>
        <span className="font-semibold tabular-nums" data-hojas-impreso="">
          {vista.hojas}
        </span>
      </span>
    </p>
  ) : (
    <p className="text-subencabezado text-texto-secundario" aria-live="polite">
      Generando…
    </p>
  );

  const previa = (
    <div
      className="relative min-h-0 overflow-hidden rounded-[14px] bg-relleno esquina-continua"
      aria-busy={cargando || undefined}
      data-vista-previa=""
    >
      {vista && visor ? (
        <iframe
          ref={marco}
          title="Vista previa del censo en PDF"
          src={`${vista.url}#view=FitH&navpanes=0`}
          className={clases(
            "block aspect-[792/612] w-full border-0 bg-white transition-opacity duration-150 motion-reduce:transition-none lg:h-full lg:aspect-auto",
            cargando && "opacity-45",
          )}
        />
      ) : vista ? (
        <div className="flex aspect-[792/612] flex-col items-center justify-center gap-1.5 px-6 text-center text-subencabezado text-texto-secundario lg:h-full lg:aspect-auto">
          <Icono nombre="imprimir" tamano={28} />
          <p>Este navegador no muestra PDF dentro de la página.</p>
          <p>Toca «{etiquetaPrincipal}» y ábrelo para imprimirlo.</p>
        </div>
      ) : (
        <div className="aspect-[792/612] lg:h-full lg:aspect-auto" />
      )}
      {cargando ? (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center gap-2 text-subencabezado text-texto-secundario"
        >
          <span className="vidrio vidrio-barra inline-flex items-center gap-2 rounded-full px-3.5 py-2">
            <IndicadorActividad />
            Generando la vista previa…
          </span>
        </div>
      ) : null}
    </div>
  );

  const fila = (titulo: string, contenido: ReactNode) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-pie font-semibold text-texto-secundario">{titulo}</span>
      {contenido}
    </div>
  );

  const modal = (
    <Hoja
      abierto={abierto}
      alCerrar={cerrar}
      titulo="Imprimir censo"
      tamano="amplio"
      acciones={
        <>
          {distintoDeJefatura ? (
            <Boton variante="plano" onClick={comoLaJefatura} data-como-jefatura="">
              Como la jefatura
            </Boton>
          ) : null}
          <Boton
            variante="relleno"
            icono="imprimir"
            ancho="movil"
            onClick={() => void entregar()}
            disabled={!vista || cargando}
            data-imprimir-modal=""
          >
            {etiquetaPrincipal}
          </Boton>
        </>
      }
    >
      {abierto ? (
        <div className="flex flex-col gap-4 lg:grid lg:h-[min(62dvh,640px)] lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
          {previa}
          <div className="flex min-w-0 flex-col gap-3.5 lg:overflow-y-auto lg:pr-0.5">
            {resumen}
            {error ? (
              <p role="alert" className="text-subencabezado font-semibold text-rojo-texto">
                {error}{" "}
                <button
                  type="button"
                  onClick={() => void generar(opciones)}
                  className="text-acento underline"
                >
                  Reintentar
                </button>
              </p>
            ) : null}
            {visor && pantalla === "escritorio" ? (
              <AvisoPapel
                papel={ETIQUETA_PAPEL[opciones.papel]}
                enElDialogo={PAPEL_EN_EL_DIALOGO[opciones.papel]}
                medida={MEDIDA_PAPEL[opciones.papel]}
                orientacion="horizontal"
              />
            ) : null}
            {fila(
              "Papel",
              <ControlSegmentado
                etiqueta="Papel"
                anchoCompleto
                valor={opciones.papel}
                alCambiar={(v) => cambiar({ papel: v as OpcionesImpreso["papel"] })}
                opciones={PAPELES.map((p) => ({ valor: p, etiqueta: ETIQUETA_PAPEL[p] }))}
              />,
            )}
            {fila(
              "Estilo",
              <ControlSegmentado
                etiqueta="Estilo"
                anchoCompleto
                valor={opciones.estilo}
                alCambiar={(v) => cambiar({ estilo: v as OpcionesImpreso["estilo"] })}
                opciones={ESTILOS.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTILO[e] }))}
              />,
            )}
            {fila(
              "Se ve en",
              <ControlSegmentado
                etiqueta="Color"
                anchoCompleto
                valor={opciones.color}
                alCambiar={(v) => cambiar({ color: v as OpcionesImpreso["color"] })}
                opciones={COLORES.map((c) => ({ valor: c, etiqueta: ETIQUETA_COLOR[c] }))}
              />,
            )}
            {fila(
              "Tamaño",
              <ControlSegmentado
                etiqueta="Tamaño"
                anchoCompleto
                valor={opciones.tamano}
                alCambiar={(v) => cambiar({ tamano: v as OpcionesImpreso["tamano"] })}
                opciones={TAMANOS.map((t) => ({ valor: t, etiqueta: ETIQUETA_TAMANO[t] }))}
              />,
            )}
            {fila(
              "Filas",
              <ControlSegmentado
                etiqueta="Filas"
                anchoCompleto
                valor={filas}
                alCambiar={(v) => cambiarFilas(v as FilasImpreso)}
                opciones={FILAS.map((f) => ({ valor: f, etiqueta: ETIQUETA_FILAS[f] }))}
              />,
            )}
            {fila(
              "Columnas",
              <ControlSegmentado
                etiqueta="Columnas"
                anchoCompleto
                valor={opciones.columnas}
                alCambiar={(v) => cambiar({ columnas: v as OpcionesImpreso["columnas"] })}
                opciones={PREAJUSTES_COLUMNAS.map((c) => ({
                  valor: c,
                  etiqueta:
                    c === "pantalla"
                      ? "Pantalla"
                      : c === "fabrica"
                        ? "Fábrica"
                        : ETIQUETA_COLUMNAS[c],
                  etiquetaAccesible: ETIQUETA_COLUMNAS[c],
                }))}
              />,
            )}
            {hayFiltros ? (
              <Interruptor
                etiqueta="Aplicar los filtros de la pantalla"
                checked={opciones.filtros}
                onChange={(e) => cambiar({ filtros: e.currentTarget.checked })}
              />
            ) : null}
            <Interruptor
              etiqueta="Anexo: recomendaciones de listos y programados"
              checked={opciones.anexoRecomendaciones}
              onChange={(e) => cambiar({ anexoRecomendaciones: e.currentTarget.checked })}
            />
            <p className="text-pie text-texto-secundario" data-ayuda-filas="">
              {filas === "pantalla"
                ? "Como en pantalla: mismo orden que tu censo, en una sola lista."
                : "Por grupos: graves, en piso, en cama de otro servicio, esperando cama y fuera."}
            </p>
            <p className="text-pie text-texto-secundario">
              {opciones.columnas === "pantalla"
                ? "Columnas como en pantalla: la pestaña abierta, en su orden, sin las apagadas ni las colapsadas."
                : "El preajuste de columnas cambia solo este papel, no tu vista."}
            </p>
          </div>
        </div>
      ) : null}
    </Hoja>
  );

  return { abrir, abierto, entregar, modal, cargando };
}
