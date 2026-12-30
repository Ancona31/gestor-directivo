"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Boton, Hoja } from "@/componentes/ui";
import {
  compartir,
  imprimirHojas,
  limpiarImpresion,
  puedeCompartir,
} from "@/componentes/impresion/entrega";
import { caminoDeEntrega, leerEntorno, type Camino } from "@/componentes/impresion/camino";
import { PanelEntrega } from "@/componentes/impresion/PanelEntrega";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";
import { VisorPDF } from "@/componentes/impresion/VisorPDF";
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
import { RenglonInterruptor } from "../_piso/AjustesDelPendiente";
import { RenglonSegmentado, SeccionHoja } from "../_piso/formatos/PiezasDeHoja";
import { usePiso } from "../_piso/contexto";
import { useCambiosEnVivo } from "../_piso/EnVivo";
import { guardarEstiloImpresoAccion, guardarFilasImpresoAccion } from "./acciones-vista";
import { pedirVistaPrevia, type PresentacionImpreso, type VistaPrevia } from "./imprimir";
import { fallaDeAccion } from "@/lib/navegacion/acciones";

/**
 * El papel en escritorio: hojas dibujadas a 300 ppp (texto chico nítido); el máximo por lado deja
 * oficio horizontal (14") cerca de 300 ppp sin pasar el límite de lienzo de Safari.
 */
const PPP_PAPEL = 300;
const MAX_LADO_PAPEL = 4400;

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
 * La vista previa muestra TODAS las hojas (pdf.js local; Safari de iOS solo pintaba la primera en
 * el <iframe>). «Imprimir» (t2-impresion, 4 dic): en el escritorio abre SIEMPRE el diálogo de
 * impresión del sistema con las hojas ya dibujadas (imprimir el visor de PDF incrustado a veces no
 * hacía nada); en el teléfono abre la hoja de compartir con el PDF ya listo, en el mismo toque. Lo
 * que pase se dice (cancelado, no se abrió) y «Abrir el documento» / «Descargar» quedan a la mano.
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
  /**
   * Por dónde sale el censo (camino.ts): la hoja de compartir en el teléfono y en el iPad, el
   * diálogo de impresión en Mac y PC. `donde` (la distribución de la pantalla) ya no basta: el iPad
   * acostado se ve como escritorio y su diálogo de impresión no sirve (u1-impresion-ipad).
   */
  const [camino, setCamino] = useState<Camino>("imprimir");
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
  /** Lo que pasó con el último «Imprimir» (null: nada que decir). */
  const [entrega, setEntrega] = useState<{ mensaje: string; tono: "info" | "atencion" } | null>(
    null,
  );
  const [imprimiendo, setImprimiendo] = useState(false);
  // Hojas para el papel (más resolución que la vista previa), dibujadas una vez por PDF.
  const paraImprimir = useRef<{ blob: Blob; hojas: Promise<HojaDibujada[]> } | null>(null);

  // La URL del PDF vive lo que la vista previa: se libera al cambiarla o al salir del censo.
  const urlActual = useRef<string | null>(null);
  const soltarImpresion = useCallback(() => {
    const previa = paraImprimir.current;
    paraImprimir.current = null;
    void previa?.hojas.then(liberarHojas, () => undefined);
  }, []);
  useEffect(
    () => () => {
      control.current?.abort();
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
      soltarImpresion();
      limpiarImpresion();
    },
    [soltarImpresion],
  );

  /** Las hojas en resolución de papel del PDF vigente (se dibujan una vez por PDF). */
  const hojasParaImprimir = useCallback(
    (blob: Blob) => {
      if (paraImprimir.current?.blob !== blob) {
        soltarImpresion();
        const hojas = dibujarHojas(blob, { ppp: PPP_PAPEL, maxLado: MAX_LADO_PAPEL });
        hojas.catch(() => {
          if (paraImprimir.current?.hojas === hojas) paraImprimir.current = null;
        });
        paraImprimir.current = { blob, hojas };
      }
      return paraImprimir.current.hojas;
    },
    [soltarImpresion],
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
      setEntrega(null);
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
      setCamino(caminoDeEntrega(leerEntorno(donde === "telefono")));
      setAbierto(true);
      void generar(opciones);
    },
    [generar, opciones],
  );

  // Alguien completó, deshizo o capturó algo con la hoja abierta: el censo se vuelve a generar.
  const alDia = useCambiosEnVivo();
  const alDiaVista = useRef(alDia);
  useEffect(() => {
    if (alDiaVista.current === alDia) return;
    alDiaVista.current = alDia;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cambió lo que imprime: se pide otro PDF
    if (abierto) void generar(opciones);
  }, [alDia, abierto, generar, opciones]);

  /** Cada cierre: lo que se estaba preparando para el papel ya no se imprime (pedido 115). */
  const cierres = useRef(0);
  const cerrar = useCallback(() => {
    cierres.current++;
    setImprimiendo(false);
    control.current?.abort();
    setCargando(false);
    setAbierto(false);
    setEntrega(null);
    limpiarImpresion();
  }, []);

  // En el escritorio, las hojas para el papel se preparan en cuanto la vista previa terminó de
  // dibujarse (antes, las dos competían y la vista tardaba más): «Imprimir» abre el diálogo sin
  // esperar. Quien toca antes las empieza en ese momento (`entregar`), en la misma resolución, y lo
  // que falte de la vista previa les cede el paso.
  const papelUrgente = useRef<Promise<unknown> | null>(null);
  const cederAlPapel = useCallback(() => papelUrgente.current, []);
  const [dibujada, setDibujada] = useState<Blob | null>(null);
  useEffect(() => {
    if (abierto && camino === "imprimir" && vista && !cargando && dibujada === vista.blob)
      void hojasParaImprimir(vista.blob).catch(() => undefined);
  }, [abierto, camino, vista, cargando, dibujada, hojasParaImprimir]);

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
      void guardarEstiloImpresoAccion(mismoEstilo(propio, estilo.servicio) ? null : propio).catch(
        fallaDeAccion,
      );
    }
  };

  const cambiarFilas = (v: FilasImpreso) => {
    const nuevas = { ...filasElegidas, [presentacion.pestana]: v };
    filasActuales.current = nuevas;
    setFilasElegidas(nuevas);
    void generar({ ...opciones, filas: v });
    if (estilo.editable) void guardarFilasImpresoAccion(nuevas).catch(fallaDeAccion);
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
      void guardarEstiloImpresoAccion(null).catch(fallaDeAccion);
      void guardarFilasImpresoAccion(null).catch(fallaDeAccion);
    }
  };

  /**
   * Segundo toque. Teléfono e iPad: la hoja de compartir con el PDF que ya está (sin esperar nada
   * antes, para no perder el toque). Mac y PC: el diálogo de impresión con las hojas dibujadas.
   */
  const entregar = async () => {
    if (!vista || imprimiendo) return;
    const { blob, nombre, url } = vista;
    if (camino !== "imprimir") {
      const archivo = new File([blob], nombre, { type: "application/pdf" });
      if (!puedeCompartir(archivo)) {
        // Sin hoja de compartir: el PDF en una pestaña nueva (desde ahí se imprime o se comparte).
        const ventana = window.open(url, "_blank");
        setEntrega(
          ventana
            ? { mensaje: "El censo se abrió en otra pestaña: imprímelo desde ahí.", tono: "info" }
            : {
                mensaje: "El navegador no abrió la pestaña. Ábrelo o descárgalo aquí:",
                tono: "atencion",
              },
        );
        return;
      }
      setEntrega(null);
      const r = await compartir(archivo, nombre);
      if (r === "compartido") {
        piso.avisar({ titulo: "Censo listo", icono: "imprimir", tono: "verde" });
        return;
      }
      setEntrega(
        r === "cancelado"
          ? { mensaje: "No se compartió. Toca «Imprimir» cuando quieras.", tono: "info" }
          : {
              mensaje:
                "No se abrió la hoja de compartir. Toca «Imprimir» otra vez, o abre o descarga el documento.",
              tono: "atencion",
            },
      );
      return;
    }
    setImprimiendo(true);
    setEntrega(null);
    const abierta = cierres.current;
    try {
      const hojas = hojasParaImprimir(blob);
      papelUrgente.current = hojas.catch(() => null);
      const listas = await hojas;
      if (cierres.current !== abierta) return;
      const r = await imprimirHojas(listas);
      if (cierres.current !== abierta) return;
      setEntrega(
        r === "abierto"
          ? {
              mensaje: "Se abrió el diálogo de impresión. ¿No salió? Ábrelo o descárgalo:",
              tono: "info",
            }
          : {
              mensaje:
                "El navegador no abrió el diálogo de impresión. Toca «Imprimir» otra vez, o ábrelo o descárgalo:",
              tono: "atencion",
            },
      );
    } catch {
      if (cierres.current !== abierta) return;
      setEntrega({
        mensaje: "No se pudo abrir el diálogo de impresión. Ábrelo o descárgalo para imprimirlo:",
        tono: "atencion",
      });
    } finally {
      if (cierres.current === abierta) setImprimiendo(false);
    }
  };

  const distintoDeJefatura =
    !mismoEstilo(opciones, estilo.servicio) ||
    opciones.columnas !== "pantalla" ||
    filas !== filasDePestana(presentacion.pestana, null);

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
    <div className="min-h-0 lg:h-full" data-vista-previa="" aria-busy={cargando || undefined}>
      <VisorPDF
        documento={vista?.blob ?? null}
        cargando={cargando}
        titulo="Vista previa del censo"
        orientacion="horizontal"
        alTerminar={setDibujada}
        cederA={cederAlPapel}
      />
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
            cargando={imprimiendo}
            data-imprimir-modal=""
          >
            Imprimir
          </Boton>
        </>
      }
    >
      {abierto ? (
        <div className="flex flex-col gap-4 lg:grid lg:h-[min(66dvh,700px)] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5">
          {previa}
          <div
            className="flex min-w-0 flex-col gap-4 lg:overflow-y-auto lg:pr-0.5"
            data-opciones-impreso=""
          >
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
            {entrega && vista ? (
              <PanelEntrega
                mensaje={entrega.mensaje}
                tono={entrega.tono}
                url={vista.url}
                nombre={vista.nombre}
                alCompartir={() => void entregar()}
              />
            ) : null}
            <SeccionHoja titulo="Hoja">
              <RenglonSegmentado
                etiqueta="Papel"
                valor={opciones.papel}
                alCambiar={(v) => cambiar({ papel: v as OpcionesImpreso["papel"] })}
                opciones={PAPELES.map((p) => ({ valor: p, etiqueta: ETIQUETA_PAPEL[p] }))}
              />
              <RenglonSegmentado
                etiqueta="Tamaño"
                valor={opciones.tamano}
                alCambiar={(v) => cambiar({ tamano: v as OpcionesImpreso["tamano"] })}
                opciones={TAMANOS.map((t) => ({ valor: t, etiqueta: ETIQUETA_TAMANO[t] }))}
              />
              <RenglonSegmentado
                etiqueta="Estilo"
                valor={opciones.estilo}
                alCambiar={(v) => cambiar({ estilo: v as OpcionesImpreso["estilo"] })}
                opciones={ESTILOS.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTILO[e] }))}
              />
              <RenglonSegmentado
                etiqueta="Se ve en"
                etiquetaAccesible="Color"
                valor={opciones.color}
                alCambiar={(v) => cambiar({ color: v as OpcionesImpreso["color"] })}
                opciones={COLORES.map((c) => ({ valor: c, etiqueta: ETIQUETA_COLOR[c] }))}
              />
            </SeccionHoja>
            <SeccionHoja
              titulo="Contenido"
              pie={
                <>
                  <p data-ayuda-filas="">
                    {filas === "pantalla"
                      ? "Como en pantalla: mismo orden que tu censo, en una sola lista."
                      : "Por grupos: graves, en piso, en cama de otro servicio, esperando cama y fuera."}
                  </p>
                  <p>
                    {opciones.columnas === "pantalla"
                      ? "Columnas como en pantalla: la pestaña abierta, en su orden, sin las apagadas ni las colapsadas."
                      : "El preajuste de columnas cambia solo este papel, no tu vista."}
                  </p>
                </>
              }
            >
              <RenglonSegmentado
                etiqueta="Filas"
                valor={filas}
                alCambiar={(v) => cambiarFilas(v as FilasImpreso)}
                opciones={FILAS.map((f) => ({ valor: f, etiqueta: ETIQUETA_FILAS[f] }))}
              />
              <RenglonSegmentado
                apilado
                etiqueta="Columnas"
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
              />
              {hayFiltros ? (
                <div data-interruptor-impreso="filtros">
                  <RenglonInterruptor
                    etiqueta="Aplicar los filtros de la pantalla"
                    descripcion="Solo salen los pacientes que ves."
                    checked={opciones.filtros}
                    onChange={(e) => cambiar({ filtros: e.currentTarget.checked })}
                  />
                </div>
              ) : null}
              <div data-interruptor-impreso="anexo">
                <RenglonInterruptor
                  etiqueta="Anexar recomendaciones"
                  descripcion="Las de listos y programados, al final del censo."
                  checked={opciones.anexoRecomendaciones}
                  onChange={(e) => cambiar({ anexoRecomendaciones: e.currentTarget.checked })}
                />
              </div>
            </SeccionHoja>
            {/* El aviso del papel, completo, abajo: junto a «Imprimir», donde se usa (m2). */}
            {camino === "imprimir" ? (
              <AvisoPapel
                papel={ETIQUETA_PAPEL[opciones.papel]}
                enElDialogo={PAPEL_EN_EL_DIALOGO[opciones.papel]}
                medida={MEDIDA_PAPEL[opciones.papel]}
                orientacion="horizontal"
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </Hoja>
  );

  return { abrir, abierto, entregar, modal, cargando };
}
