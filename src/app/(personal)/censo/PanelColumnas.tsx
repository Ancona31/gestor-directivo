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
import { noSabemos } from "@/lib/navegacion/acciones";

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
  const r = await ordenarColumnasAccion(esOrdenDeFabrica(nuevo) ? null : nuevo).catch(noSabemos);
  ctx.base.current = null;
  if (!r.ok) {
    ctx.setOrden(previo);
    ctx.avisar({
      titulo: "codigo" in r ? "No llegó la respuesta" : "No se guardó el orden",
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
  const r = await apagarColumnasAccion(sonApagadasDeFabrica(nuevas) ? null : nuevas).catch(
    noSabemos,
  );
  if (!r.ok) {
    ctx.setApagadas(previas);
    ctx.avisar({
      titulo: "codigo" in r ? "No llegó la respuesta" : "No se guardaron las columnas",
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

/** Cómo se usa el panel: la oficial (el jefe la decide; los demás solo la ven) o «Mi vista». */
export type ModoPanelColumnas = "oficial-jefe" | "oficial-lectura" | "mi_vista";

const NOMBRE_TAREA = "Tarea";

/**
 * Panel «Columnas» de la barra del censo, según la pestaña:
 * - Oficial, jefe: decide para todo el servicio el orden (lista con asa: sirve en tableta) y qué
 *   columnas lleva (casillas): lo ven todos y el impreso de la oficial sale así; puede restablecer
 *   lo de fábrica. La «Tarea» (solo él la ve) se prende aparte.
 * - Oficial, los demás: solo lectura; para acomodarlas a su gusto, «Mi vista».
 * - Mi vista: cada quien ordena y oculta (también lo que la oficial apaga) y puede volver a la
 *   oficial. La cama va fija al inicio y siempre prendida; nombre y NSS no se ocultan.
 */
export function PanelColumnas({
  modo,
  orden,
  ocultas,
  fijasVisibles,
  alAlternar,
  alMover,
  alRestablecer,
  restablecida,
  claseDisparador,
  tarea,
  alIrAMiVista,
}: {
  modo: ModoPanelColumnas;
  /** Orden completo de lo que se lista (sin la cama). */
  orden: readonly string[];
  /** Apagadas (oficial) u ocultas (Mi vista). */
  ocultas: readonly string[];
  /** Columnas que no se pueden ocultar (nombre y NSS). */
  fijasVisibles: readonly string[];
  alAlternar: (clave: string) => void;
  alMover: (clave: string, destino: number) => void;
  alRestablecer: () => void;
  /** Ya está como de fábrica (oficial) o como la oficial (Mi vista): el botón se apaga. */
  restablecida: boolean;
  claseDisparador: string;
  /** Oficial, solo el jefe: la columna «Tarea» (solo él la ve). */
  tarea?: { visible: boolean; alAlternar: () => void };
  alIrAMiVista?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const lectura = modo === "oficial-lectura";
  const nombre = (c: string) =>
    c === "tarea" ? NOMBRE_TAREA : (NOMBRE_COLUMNA[c as ColumnaOrdenable] ?? c);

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
        aria-label={modo === "mi_vista" ? "Columnas de mi vista" : "Columnas del censo"}
        className="rounded-[0.875rem] p-1.5"
      >
        <div className="px-2 pt-1 pb-1.5">
          <p className="text-pie font-semibold text-texto">
            {modo === "mi_vista" ? "Columnas de mi vista" : "Columnas de la oficial"}
          </p>
          <p className="mt-0.5 text-leyenda text-texto-secundario">
            {modo === "oficial-jefe"
              ? "Tú decides el orden y qué columnas lleva la vista oficial: la ven todos y sale así en su impreso."
              : modo === "mi_vista"
                ? "Solo para ti: acomoda y oculta a tu gusto. No cambia la oficial ni lo que ven los demás."
                : "La vista oficial la define la jefatura. Para acomodar las columnas a tu gusto, usa «Mi vista»."}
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
            <span className="min-w-0 flex-1 truncate">{NOMBRE_TAREA}</span>
            <span className="text-leyenda text-texto-secundario">Solo la ves tú</span>
          </label>
        ) : null}
        <div className="max-h-[min(62dvh,34rem)] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          <ListaReordenable
            etiqueta="Orden de las columnas"
            alMover={lectura ? undefined : (clave, destino) => alMover(clave, destino)}
            elementos={orden.map((clave) => {
              const siempre = fijasVisibles.includes(clave);
              const visible = siempre || !ocultas.includes(clave);
              const bloqueada = siempre || lectura;
              return {
                clave,
                etiqueta: nombre(clave),
                contenido: (
                  <label
                    className={clases(
                      "flex min-h-9 items-center gap-2 rounded-[7px] px-2 text-pie text-texto",
                      !bloqueada && "cursor-pointer [@media(hover:hover)]:hover:bg-relleno-suave",
                      lectura && !visible && "text-texto-secundario",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="casilla-densa"
                      checked={visible}
                      disabled={bloqueada}
                      onChange={() => alAlternar(clave)}
                      aria-label={`Mostrar ${nombre(clave)}`}
                    />
                    <span className="min-w-0 flex-1 truncate">{nombre(clave)}</span>
                    {siempre ? (
                      <span className="text-leyenda text-texto-secundario">Siempre</span>
                    ) : clave === "tarea" ? (
                      <span className="text-leyenda text-texto-secundario">Solo la ves tú</span>
                    ) : lectura && !visible ? (
                      <span className="text-leyenda text-texto-secundario">Apagada</span>
                    ) : null}
                  </label>
                ),
              };
            })}
          />
        </div>
        <div className="mt-1 border-t border-separador px-1 pt-1.5">
          {lectura ? (
            alIrAMiVista ? (
              <button
                type="button"
                onClick={() => {
                  setAbierto(false);
                  alIrAMiVista();
                }}
                className="inline-flex min-h-8 w-full items-center gap-2 rounded-[7px] px-1.5 text-left text-pie font-medium text-acento [@media(hover:hover)]:hover:bg-relleno-suave"
              >
                <Icono nombre="persona" tamano={14} grosor={2.2} />
                Ir a «Mi vista»
              </button>
            ) : null
          ) : (
            <button
              type="button"
              disabled={restablecida}
              onClick={alRestablecer}
              className="inline-flex min-h-8 w-full items-center gap-2 rounded-[7px] px-1.5 text-left text-pie font-medium text-acento disabled:text-texto-secundario disabled:opacity-60 [@media(hover:hover)]:enabled:hover:bg-relleno-suave"
            >
              <Icono nombre="deshacer" tamano={14} grosor={2.2} />
              {modo === "mi_vista"
                ? restablecida
                  ? "Igual que la oficial"
                  : "Restablecer a la oficial"
                : restablecida
                  ? "Como de fábrica"
                  : "Restablecer de fábrica"}
            </button>
          )}
        </div>
      </Popover>
    </>
  );
}
