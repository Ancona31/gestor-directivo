"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clases, Icono, ListaReordenable, Popover } from "@/componentes/ui";
import {
  alternarApagada,
  esOrdenDeFabrica,
  mismoOrden,
  normalizarApagadas,
  sonApagadasDeFabrica,
  moverA,
  moverEntreVisibles,
  NOMBRE_COLUMNA,
  normalizarOrden,
  type ColumnaOrdenable,
} from "@/lib/dominio/censo/columnas";
import { usePiso } from "../_piso/contexto";
import { apagarColumnasAccion, ordenarColumnasAccion } from "./acciones-columnas";

/** Espera tras el último cambio antes de guardar (teclado: varias flechas seguidas = un cambio). */
const ESPERA_GUARDAR_MS = 650;

interface ContextoGuardar {
  avisar: ReturnType<typeof usePiso>["avisar"];
  setOrden: (o: ColumnaOrdenable[]) => void;
  base: { current: ColumnaOrdenable[] | null };
}

/** Guarda en la base; si falla vuelve al anterior. El aviso ofrece Deshacer (otro guardado). */
async function guardarOrden(
  ctx: ContextoGuardar,
  nuevo: ColumnaOrdenable[],
  previo: ColumnaOrdenable[],
): Promise<void> {
  const r = await ordenarColumnasAccion(esOrdenDeFabrica(nuevo) ? null : nuevo);
  ctx.base.current = null;
  if (!r.ok) {
    ctx.setOrden(previo);
    ctx.avisar({
      titulo: "No se guardó el orden",
      mensaje: r.error,
      icono: "atencion",
      tono: "rojo",
    });
    return;
  }
  ctx.avisar({
    titulo: esOrdenDeFabrica(r.orden) ? "Orden de fábrica" : "Orden de columnas guardado",
    mensaje: "Lo ve todo el servicio y sale así en el impreso.",
    icono: "columnas",
    tono: "verde",
    accion: mismoOrden(previo, r.orden)
      ? undefined
      : {
          etiqueta: "Deshacer",
          alElegir: () => {
            ctx.setOrden(previo);
            void guardarOrden(ctx, previo, r.orden);
          },
        },
  });
}

/**
 * Orden de las columnas del censo del servicio (0206). Lo cambia solo el jefe: arrastrando los
 * encabezados de la tabla o desde el panel «Columnas». Se aplica al instante y se guarda solo
 * (sin botón), con un aviso breve que ofrece Deshacer; si la base lo rechaza, vuelve al anterior.
 * Para los demás es solo lectura: siguen el orden que llega del servidor.
 */
export function useOrdenColumnas(delServidor: readonly string[], esJefe: boolean) {
  const piso = usePiso();
  const servidor = normalizarOrden(delServidor);
  const firmaServidor = servidor.join("|");
  const [orden, setOrden] = useState<ColumnaOrdenable[]>(servidor);
  const [previoServidor, setPrevioServidor] = useState(firmaServidor);
  /** Orden guardado antes de la tanda de cambios en curso (para deshacer y para revertir). */
  const base = useRef<ColumnaOrdenable[] | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si el servidor trae otro orden (lo guardado, u otra sesión del jefe), se adopta.
  if (previoServidor !== firmaServidor) {
    setPrevioServidor(firmaServidor);
    setOrden(servidor);
  }

  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );

  const guardar = useCallback(
    (nuevo: ColumnaOrdenable[], previo: ColumnaOrdenable[]) =>
      guardarOrden({ avisar: piso.avisar, setOrden, base }, nuevo, previo),
    [piso],
  );

  const cambiar = useCallback(
    (nuevo: ColumnaOrdenable[], inmediato = false) => {
      if (!esJefe || mismoOrden(nuevo, orden)) return;
      base.current ??= orden;
      setOrden(nuevo);
      if (temporizador.current) clearTimeout(temporizador.current);
      const previo = base.current;
      temporizador.current = setTimeout(
        () => {
          temporizador.current = null;
          if (mismoOrden(nuevo, previo)) {
            base.current = null;
            return;
          }
          void guardar(nuevo, previo);
        },
        inmediato ? 0 : ESPERA_GUARDAR_MS,
      );
    },
    [esJefe, guardar, orden],
  );

  return {
    orden,
    /** Mover desde la tabla: `destino` entre las columnas visibles movibles. */
    moverEnTabla: (
      visibles: readonly ColumnaOrdenable[],
      clave: ColumnaOrdenable,
      destino: number,
    ) => cambiar(moverEntreVisibles(orden, visibles, clave, destino)),
    /** Mover desde el panel: `destino` en el orden completo. */
    moverEnPanel: (clave: ColumnaOrdenable, destino: number) =>
      cambiar(moverA(orden, clave, destino)),
    restablecer: () => cambiar(normalizarOrden(null), true),
  };
}

/** Guarda las apagadas; si falla vuelve a las anteriores. El aviso ofrece Deshacer (otro guardado). */
async function guardarApagadas(
  ctx: {
    avisar: ReturnType<typeof usePiso>["avisar"];
    setApagadas: (a: ColumnaOrdenable[]) => void;
  },
  nuevas: ColumnaOrdenable[],
  previas: ColumnaOrdenable[],
): Promise<void> {
  ctx.setApagadas(nuevas);
  const r = await apagarColumnasAccion(sonApagadasDeFabrica(nuevas) ? null : nuevas);
  if (!r.ok) {
    ctx.setApagadas(previas);
    ctx.avisar({
      titulo: "No se guardaron las columnas",
      mensaje: r.error,
      icono: "atencion",
      tono: "rojo",
    });
    return;
  }
  ctx.avisar({
    titulo: "Columnas del censo guardadas",
    mensaje: "Lo ve todo el servicio y sale así en el impreso.",
    icono: "columnas",
    tono: "verde",
    accion: mismoOrden(previas, r.apagadas)
      ? undefined
      : { etiqueta: "Deshacer", alElegir: () => void guardarApagadas(ctx, previas, r.apagadas) },
  });
}

/**
 * Columnas prendidas del censo del servicio (0218). Las cambia solo el jefe, una casilla a la
 * vez: se aplica al instante y se guarda sola, con aviso y Deshacer; si la base lo rechaza,
 * vuelve a lo anterior. Para los demás es solo lectura (lo que llega del servidor).
 */
export function useColumnasApagadas(delServidor: unknown, esJefe: boolean) {
  const piso = usePiso();
  const servidor = normalizarApagadas(delServidor);
  const firmaServidor = servidor.join("|");
  const [apagadas, setApagadas] = useState<ColumnaOrdenable[]>(servidor);
  const [previoServidor, setPrevioServidor] = useState(firmaServidor);
  if (previoServidor !== firmaServidor) {
    setPrevioServidor(firmaServidor);
    setApagadas(servidor);
  }

  const guardar = useCallback(
    (nuevas: ColumnaOrdenable[], previas: ColumnaOrdenable[]) =>
      guardarApagadas({ avisar: piso.avisar, setApagadas }, nuevas, previas),
    [piso],
  );

  return {
    apagadas,
    alternar: (clave: ColumnaOrdenable) => {
      if (!esJefe) return;
      const nuevas = alternarApagada(apagadas, clave);
      if (!mismoOrden(nuevas, apagadas)) void guardar(nuevas, apagadas);
    },
    restablecer: () => {
      if (esJefe && !sonApagadasDeFabrica(apagadas))
        void guardar(normalizarApagadas(null), apagadas);
    },
  };
}

/**
 * Panel «Columnas» de la barra del censo. El jefe decide para todo el servicio el orden (lista con
 * asa: sirve en tableta) y qué columnas lleva (casillas): lo ven todos y el impreso sale así; puede
 * restablecer lo de fábrica. Los demás eligen con las casillas qué ven solo en su pantalla (sin
 * tocar el impreso ni a nadie más); las que apagó el jefe no se pueden prender. La cama va fija al
 * inicio y siempre prendida.
 */
export function PanelColumnas({
  orden,
  ocultas,
  apagadas,
  fijasVisibles,
  esJefe,
  alAlternar,
  alMover,
  alRestablecer,
  claseDisparador,
  tarea,
}: {
  orden: readonly ColumnaOrdenable[];
  /** Las que oculta quien mira, solo en su pantalla (no aplica al jefe). */
  ocultas: readonly string[];
  /** Las que el jefe apagó para el servicio (0218). */
  apagadas: readonly string[];
  /** Columnas que no se pueden ocultar (nombre y NSS). */
  fijasVisibles: readonly string[];
  esJefe: boolean;
  /** Jefe: prende o apaga para el servicio; los demás: oculta o muestra en su pantalla. */
  alAlternar: (clave: ColumnaOrdenable) => void;
  alMover: (clave: ColumnaOrdenable, destino: number) => void;
  alRestablecer: () => void;
  claseDisparador: string;
  /** Solo el jefe: la columna «Tarea» (asignar un pendiente sin abrir la ficha), solo para él. */
  tarea?: { visible: boolean; alAlternar: () => void };
}) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const fabrica = esOrdenDeFabrica(orden) && sonApagadasDeFabrica(apagadas);

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label="Columnas"
        onClick={() => setAbierto((a) => !a)}
        className={claseDisparador}
      >
        <span className="inline-flex items-center gap-1.5">
          <Icono nombre="columnas" tamano={16} />
          Columnas
        </span>
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        ancla={boton}
        ancho={288}
        alinear="fin"
        velo="auto"
        role="dialog"
        aria-label="Columnas del censo"
        className="rounded-[0.875rem] p-1.5"
      >
        <div className="px-2 pt-1 pb-1.5">
          <p className="text-pie font-semibold text-texto">Columnas</p>
          <p className="mt-0.5 text-leyenda text-texto-secundario">
            {esJefe
              ? "Tú decides el orden y qué columnas lleva el censo: lo ven todos y sale así en el impreso."
              : "El orden y las columnas los define la jefatura; el impreso sale así. Lo que ocultes aquí solo cambia tu pantalla."}
          </p>
        </div>
        <div className="flex min-h-9 items-center gap-2 rounded-[7px] px-2 text-pie text-texto-secundario">
          <Icono nombre="candado" tamano={13} grosor={2.2} className="shrink-0" />
          <span className="flex-1 font-medium text-texto">Cama</span>
          <span className="text-leyenda">Fija al inicio</span>
        </div>
        {tarea ? (
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-[7px] px-2 text-pie text-texto [@media(hover:hover)]:hover:bg-relleno-suave">
            <input
              type="checkbox"
              className="casilla-densa"
              checked={tarea.visible}
              onChange={tarea.alAlternar}
              aria-label="Mostrar Tarea"
            />
            <span className="min-w-0 flex-1 truncate">Tarea</span>
            <span className="text-leyenda text-texto-secundario">Solo la ves tú</span>
          </label>
        ) : null}
        <div className="max-h-[min(62dvh,34rem)] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          <ListaReordenable
            etiqueta="Orden de las columnas"
            alMover={
              esJefe ? (clave, destino) => alMover(clave as ColumnaOrdenable, destino) : undefined
            }
            elementos={orden.map((clave) => {
              const siempre = fijasVisibles.includes(clave);
              const apagada = !siempre && apagadas.includes(clave);
              // Jefe: la casilla es la del servicio. Los demás: la de su pantalla, sin poder
              // prender lo que apagó la jefatura.
              const visible = siempre || (!apagada && (esJefe || !ocultas.includes(clave)));
              const bloqueada = siempre || (!esJefe && apagada);
              return {
                clave,
                etiqueta: NOMBRE_COLUMNA[clave],
                contenido: (
                  <label
                    className={clases(
                      "flex min-h-9 items-center gap-2 rounded-[7px] px-2 text-pie text-texto",
                      !bloqueada && "cursor-pointer [@media(hover:hover)]:hover:bg-relleno-suave",
                      !esJefe && apagada && "text-texto-secundario",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="casilla-densa"
                      checked={visible}
                      disabled={bloqueada}
                      onChange={() => alAlternar(clave)}
                      aria-label={`Mostrar ${NOMBRE_COLUMNA[clave]}`}
                    />
                    <span className="min-w-0 flex-1 truncate">{NOMBRE_COLUMNA[clave]}</span>
                    {siempre ? (
                      <span className="text-leyenda text-texto-secundario">Siempre</span>
                    ) : !esJefe && apagada ? (
                      <span className="text-leyenda text-texto-secundario">Apagada</span>
                    ) : null}
                  </label>
                ),
              };
            })}
          />
        </div>
        {esJefe ? (
          <div className="mt-1 border-t border-separador px-1 pt-1.5">
            <button
              type="button"
              disabled={fabrica}
              onClick={alRestablecer}
              className="inline-flex min-h-8 w-full items-center gap-2 rounded-[7px] px-1.5 text-left text-pie font-medium text-acento disabled:text-texto-secundario disabled:opacity-60 [@media(hover:hover)]:enabled:hover:bg-relleno-suave"
            >
              <Icono nombre="deshacer" tamano={14} grosor={2.2} />
              {fabrica ? "Como de fábrica" : "Restablecer de fábrica"}
            </button>
          </div>
        ) : null}
      </Popover>
    </>
  );
}
