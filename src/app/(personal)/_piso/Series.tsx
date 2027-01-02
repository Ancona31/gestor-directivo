"use client";

/**
 * Pendientes recurrentes (0599; Ángel, 5 dic; docs/especificacion/origen/pendientes-recurrentes.md).
 *  - «Se repite» en «Agregar pendiente» (`useSerieNueva` + `OpcionesSeRepite`): un interruptor; al
 *    encenderlo, cada cuánto (un toque: diario por omisión), hasta cuándo (el alta por omisión) y,
 *    para curación, transfusión o el pendiente simple, «Pide foto». Luego se toca el pendiente.
 *  - `ProveedorSeries` (en el marco del piso): las series vivas del censo, leídas una vez y al día
 *    con la señal en vivo del servicio. De ahí salen la marca discreta de omisiones de la ficha y de
 *    la tarjeta del pase, y la tarjeta del tablero del jefe.
 *  - `SeccionSeries` (ficha): cada serie con su tira (hecha, no realizada, vigente; quién y cuándo;
 *    las fotos en orden) y sus controles (pausar, reanudar, cambiar frecuencia, terminar).
 * Sin aviso en el momento de una omisión (Ángel: «no hace falta una alerta»): solo queda registrada,
 * discreta, para cuando se pase visita o se abra la ficha.
 */
import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useCuidarDia, useReloj } from "@/componentes/RelojDelHospital";
import { Boton, clases, Icono, Lista, Modal, Stepper } from "@/componentes/ui";
import type { PedidoPendiente, TipoPendiente } from "@/lib/dominio/censo";
import { sumarDias } from "@/lib/dominio/censo/alta";
import {
  ETIQUETA_FRECUENCIA,
  faltaEnOpciones,
  FRECUENCIAS,
  marcaDeOmisiones,
  OPCIONES_SERIE_INICIALES,
  seRepiteTipo,
  TEXTO_RESULTADO,
  textoHasta,
  textoMotivo,
  type FrecuenciaSerie,
  type HastaSerie,
  type OpcionesSerie,
  type ResumenSerie,
  type VueltaDeSerie,
} from "@/lib/dominio/pendientes-recurrentes";
import { suscribirEnVivo } from "@/lib/en-vivo/conexion";
import { mirarLectura } from "@/lib/en-vivo/lectura-por-cambios";
import { crearRafaga } from "@/lib/en-vivo/rafaga";
import { mirarCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import { cambiarSerieAccion, crearSerieAccion } from "./acciones-series";
import { usePiso } from "./contexto";
import { envioDe } from "./mandar-pendiente";
import { ErrorDeLectura } from "./HistorialPendientes";
import { useParteDeFicha } from "./LecturaDeFicha";
import {
  GrupoAjustes,
  ListaDeOpciones,
  RenglonAccion,
  RenglonElegir,
  RenglonInterruptor,
  useRenglonAbierto,
  type RenglonAbierto,
} from "./AjustesDelPendiente";
import { fechaCorta, hora } from "./formato";
import { useEnVivoDelPiso } from "./EnVivo";
import { guardando, transporteDeSiempre } from "./useEnVivo";
import { fallaDeAccionCallada, guardarAccion } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

// ── Pedir: «Se repite» ──────────────────────────────────────────────────────────

/** «Se repite» como se dejó, para regresarlo si no se guardó. */
export interface SerieEscrita {
  activa: boolean;
  opciones: OpcionesSerie;
  /** La fecha fin la puso la persona: no se mueve. */
  fechaElegida: boolean;
}

/** Estado de «Se repite» de una apertura del diálogo y el guardado de la serie. */
export function useSerieNueva(
  abierto: boolean,
  /** Regresa algo que no se guardó: como estaba. */
  alVolver?: SerieEscrita,
) {
  const piso = usePiso();
  const [activa, setActiva] = useState(false);
  const [escritas, setOpciones] = useState<OpcionesSerie>(OPCIONES_SERIE_INICIALES);
  const [fechaElegida, setFechaElegida] = useState(false);
  const [errorDeDia, setErrorDeDia] = useState<string | null>(null);
  const { hoy } = useReloj();
  // Elegir y guardar esperan cada uno su turno.
  const eleccion = useCuidarDia();
  const guardado = useCuidarDia();
  // La fecha propuesta es siempre mañana, aunque cambie el día con la hoja abierta.
  const opciones = useMemo<OpcionesSerie>(
    () =>
      escritas.hasta === "fecha" && !fechaElegida
        ? { ...escritas, hastaFecha: sumarDias(hoy, 1) }
        : escritas,
    [escritas, fechaElegida, hoy],
  );
  // Cada apertura empieza apagada y con lo de omisión (diario, hasta el alta, sin foto).
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setActiva(alVolver?.activa ?? false);
      setOpciones(alVolver?.opciones ?? OPCIONES_SERIE_INICIALES);
      setFechaElegida(alVolver?.fechaElegida ?? false);
      setErrorDeDia(null);
    }
  }

  const envio = useCallback(
    (
      estanciaId: string,
      pedido: PedidoPendiente,
      quien: { para: string | null; prioritario: boolean; nombrePara?: string | null },
    ) =>
      envioDe(
        pedido,
        {
          nombre: "Agregar pendiente que se repite",
          accion: crearSerieAccion,
          args: (clave) => [
            estanciaId,
            pedido,
            opciones,
            { para: quien.para, prioritario: quien.prioritario },
            clave,
          ],
          repetible: true,
        },
        (v) => {
          piso.avisar({
            titulo: quien.nombrePara ? `Se repite · para ${quien.nombrePara}` : "Se repite",
            mensaje: `${v.texto} · ${ETIQUETA_FRECUENCIA[opciones.frecuencia].toLowerCase()}, ${textoHasta(
              {
                hasta: opciones.hasta,
                veces: opciones.veces ?? null,
                hasta_fecha: opciones.hastaFecha ?? null,
              },
            )}`,
            icono: "repetir",
            tono: "acento",
          });
          return v.pendienteId;
        },
        piso.revisar,
      ),
    [opciones, piso],
  );

  return {
    activa,
    setActiva,
    opciones,
    cambiar: (c: Partial<OpcionesSerie>) => setOpciones((o) => ({ ...o, ...c })),
    /** «Hasta cuándo»: «Hasta una fecha» propone mañana, y antes confirma la hora. */
    elegirHasta: (hasta: HastaSerie) => {
      setErrorDeDia(null);
      const poner = () =>
        setOpciones((o) => ({
          ...o,
          hasta,
          veces: hasta === "veces" ? (o.veces ?? 3) : o.veces,
        }));
      if (hasta !== "fecha") {
        eleccion.olvidar();
        return poner();
      }
      eleccion.cuidar(() => {
        if (!escritas.hastaFecha) setFechaElegida(false);
        poner();
      }, setErrorDeDia);
    },
    ponerFecha: (fecha: string | null) => {
      setErrorDeDia(null);
      setFechaElegida(true);
      setOpciones((o) => ({ ...o, hastaFecha: fecha }));
    },
    errorDeDia,
    /** Guardar: si lleva fecha fin (o se está eligiendo), primero se confirma la hora. */
    cuidar: (hacer: () => void, alFallar: (texto: string) => void) =>
      activa && (escritas.hasta === "fecha" || eleccion.confirmando)
        ? guardado.cuidar(hacer, alFallar)
        : hacer(),
    /** Esperando la hora para guardar. */
    confirmando: guardado.confirmando,
    escrita: { activa, opciones, fechaElegida } satisfies SerieEscrita,
    /** Lo que falta para poder pedirla (null: lista). */
    falta: activa ? faltaEnOpciones(opciones) : null,
    /** ¿Este tipo se puede pedir así? */
    admite: (t: TipoPendiente) => seRepiteTipo(t),
    envio,
  };
}

const HASTA: { valor: HastaSerie; texto: string }[] = [
  { valor: "alta", texto: "Hasta el alta" },
  { valor: "veces", texto: "Unas veces" },
  { valor: "fecha", texto: "Hasta una fecha" },
];

/** «Hasta cuándo» en su renglón: «Hasta el alta», «3 veces», «Hasta el 12 dic». */
function valorHasta(o: OpcionesSerie): string {
  const t = textoHasta({
    hasta: o.hasta,
    veces: o.veces ?? null,
    hasta_fecha: o.hastaFecha ?? null,
  });
  if (o.hasta === "fecha" && !o.hastaFecha) return "Hasta una fecha";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * «Se repite» en el grupo de renglones de «Agregar pendiente» (z1, lista de ajustes): el interruptor
 * y, encendido, «Cada cuánto» y «Hasta cuándo» (cada uno se abre en el sitio) y «Foto en cada
 * vuelta». Las reglas son las de 0599; solo cambió cómo se ven. Va DENTRO de un `GrupoAjustes`; la
 * nota de ayuda y lo que falta van debajo del grupo, con `PieSeRepite`.
 */
export function RenglonesSeRepite({
  serie,
  renglones,
  deshabilitado,
}: {
  serie: ReturnType<typeof useSerieNueva>;
  renglones: RenglonAbierto;
  deshabilitado?: boolean;
}) {
  const o = serie.opciones;
  const cambiar = serie.cambiar;
  return (
    <>
      <RenglonInterruptor
        etiqueta="Se repite"
        checked={serie.activa}
        disabled={deshabilitado}
        onChange={(e) => {
          serie.setActiva(e.currentTarget.checked);
          if (renglones.abierto === "cada" || renglones.abierto === "hasta") renglones.cerrar();
        }}
        data-interruptor-se-repite=""
      />
      {serie.activa ? (
        <>
          <RenglonElegir
            clave="cada"
            etiqueta="Cada cuánto"
            valor={ETIQUETA_FRECUENCIA[o.frecuencia]}
            resaltado
            renglones={renglones}
            deshabilitado={deshabilitado}
          >
            <ListaDeOpciones
              etiqueta="Cada cuánto"
              elegida={o.frecuencia}
              deshabilitado={deshabilitado}
              alElegir={(f) => {
                cambiar({ frecuencia: f as FrecuenciaSerie });
                renglones.cerrar();
              }}
              opciones={FRECUENCIAS.map((f) => ({
                valor: f,
                titulo: ETIQUETA_FRECUENCIA[f],
                datos: { "data-frecuencia": f },
              }))}
            />
          </RenglonElegir>
          <RenglonElegir
            clave="hasta"
            etiqueta="Hasta cuándo"
            valor={valorHasta(o)}
            resaltado
            renglones={renglones}
            deshabilitado={deshabilitado}
          >
            <ListaDeOpciones
              etiqueta="Hasta cuándo"
              elegida={o.hasta}
              deshabilitado={deshabilitado}
              alElegir={(v) => {
                const h = v as HastaSerie;
                serie.elegirHasta(h);
                // «Hasta el alta» cierra; «Unas veces» y «Hasta una fecha» piden algo más aquí.
                if (h === "alta") renglones.cerrar();
              }}
              opciones={HASTA.map((h) => ({
                valor: h.valor,
                titulo: h.texto,
                datos: { "data-hasta": h.valor },
              }))}
            >
              {o.hasta === "veces" ? (
                <div className="flex min-h-toque items-center justify-between gap-3 py-1.5 pr-4 pl-8">
                  <span className="text-cuerpo text-texto">¿Cuántas?</span>
                  <Stepper
                    etiqueta="veces"
                    valor={o.veces ?? 1}
                    minimo={1}
                    maximo={60}
                    alCambiar={(v) => cambiar({ veces: v })}
                    formato={(v) => (v === 1 ? "1 vez" : `${v} veces`)}
                  />
                </div>
              ) : null}
              {o.hasta === "fecha" ? (
                <label className="flex min-h-toque items-center justify-between gap-3 py-1.5 pr-4 pl-8">
                  <span className="text-cuerpo text-texto">Termina el</span>
                  <input
                    type="date"
                    value={o.hastaFecha ?? ""}
                    disabled={deshabilitado}
                    onChange={(e) => serie.ponerFecha(e.target.value || null)}
                    className="h-9 min-w-0 rounded-lg bg-relleno px-2 text-subencabezado text-texto"
                    data-hasta-fecha=""
                  />
                </label>
              ) : null}
            </ListaDeOpciones>
          </RenglonElegir>
          <RenglonInterruptor
            etiqueta="Foto en cada vuelta"
            checked={o.exigeFoto}
            disabled={deshabilitado}
            onChange={(e) => cambiar({ exigeFoto: e.currentTarget.checked })}
            data-pide-foto-serie=""
          />
        </>
      ) : null}
    </>
  );
}

/** Debajo del grupo, con «Se repite» encendido: la nota de ayuda y lo que falta. */
export function PieSeRepite({ serie }: { serie: ReturnType<typeof useSerieNueva> }) {
  if (!serie.activa) return null;
  return (
    <div className="flex flex-col gap-1 px-4" data-se-repite="">
      <p className="text-pie text-texto-secundario">
        {serie.opciones.exigeFoto
          ? "No se marca hecha sin su foto. Si no se hace en su periodo, queda como no realizada."
          : "Si no se hace en su periodo, queda como no realizada y sale la siguiente."}
      </p>
      {serie.falta || serie.errorDeDia ? (
        <p role="alert" className="text-pie text-rojo-texto">
          {serie.falta ?? serie.errorDeDia}
        </p>
      ) : null}
    </div>
  );
}

// ── Las series del piso (marcas del pase y de la ficha, tablero del jefe) ─────────

interface ValorSeries {
  lista: ResumenSerie[] | null;
  porEstancia: ReadonlyMap<string, ResumenSerie[]>;
}
const Contexto = createContext<ValorSeries>({ lista: null, porEstancia: new Map() });

export const useSeriesDelPiso = () => useContext(Contexto);
const NINGUNA: ResumenSerie[] = [];
export const useSeriesDe = (estanciaId: string) =>
  useContext(Contexto).porEstancia.get(estanciaId) ?? NINGUNA;

const huella = (l: ResumenSerie[] | null) =>
  l
    ? l
        .map(
          (s) =>
            `${s.id}:${s.estado}:${s.vueltas}:${s.omisiones}:${s.racha}:${s.vigente?.numero ?? 0}`,
        )
        .join("|")
    : "";

export function ProveedorSeries({
  inicial,
  vigilar,
  children,
}: {
  /** Lo que leyó el servidor con la pantalla (undefined: se lee al montar). */
  inicial?: ResumenSerie[] | null;
  vigilar: boolean;
  children: ReactNode;
}) {
  const [lista, setLista] = useState<ResumenSerie[] | null>(inicial ?? null);
  const [previo, setPrevio] = useState(inicial);
  if (inicial !== previo) {
    setPrevio(inicial);
    if (inicial) setLista(inicial);
  }
  const actual = useRef(huella(lista));
  const suyos = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    actual.current = huella(lista);
  }, [lista]);
  const sinInicial = !inicial;
  const { porCambios, cursor, yo } = useEnVivoDelPiso();
  const cursorRef = useRef(cursor);
  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);
  useEffect(() => {
    if (!vigilar || !porCambios) return;
    const esta = mirarLectura<ResumenSerie[]>({
      clases: "series",
      cursor: cursorRef.current,
      primera: () => leerAparte("seriesDelPiso").catch(fallaDeAccionCallada),
      suyos: () => suyos.current,
      leer: () => leerAparte("seriesConCursor").catch(fallaDeAccionCallada),
      recibir: (l) => {
        // También sin ninguna serie: ya se sabe que no hay de quién.
        suyos.current = new Set(l.map((s) => s.estancia_id));
        if (huella(l) !== actual.current) setLista(l);
      },
      guardando,
      yo,
      mirar: mirarCambios,
    });
    return esta.dejar;
  }, [vigilar, porCambios, yo]);
  useEffect(() => {
    if (!vigilar || porCambios) return;
    let vigente = true;
    let leyendo = false;
    const leer = async () => {
      if (leyendo) return;
      leyendo = true;
      const l = await leerAparte("seriesDelPiso").catch(fallaDeAccionCallada);
      leyendo = false;
      if (!vigente || !l || huella(l) === actual.current) return;
      setLista(l);
    };
    const rafaga = crearRafaga(() => void leer(), 1_000, 3_000);
    // Suscrito (o de vuelta): lo que cambió entre la lectura de la lista y la suscripción no llegó
    // como aviso (q2). Una lectura; si nada cambió, la huella de la lista lo descarta. Si el canal
    // de la pestaña ya estaba suscrito al montar, no hace falta: la lectura del montaje va después.
    let montando = true;
    const quitar = suscribirEnVivo(
      {
        alAviso: () => rafaga.avisar(),
        alEstado: (v) => {
          if (v && !(montando && sinInicial)) rafaga.avisar();
        },
      },
      transporteDeSiempre,
    );
    montando = false;
    const alVolver = () => {
      if (document.visibilityState === "visible") void leer();
    };
    document.addEventListener("visibilitychange", alVolver);
    if (sinInicial) void leer();
    return () => {
      vigente = false;
      quitar();
      rafaga.cancelar();
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [vigilar, porCambios, sinInicial]);
  const valor = useMemo<ValorSeries>(() => {
    const m = new Map<string, ResumenSerie[]>();
    for (const s of lista ?? []) m.set(s.estancia_id, [...(m.get(s.estancia_id) ?? []), s]);
    return { lista, porEstancia: m };
  }, [lista]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/**
 * La marca discreta de un paciente: «Curación · no se hizo ayer · 3 omisiones». Solo las series
 * con alguna omisión; nada si todo va al día.
 */
export function MarcaOmisiones({
  estanciaId,
  className,
}: {
  estanciaId: string;
  className?: string;
}) {
  const series = useSeriesDe(estanciaId).filter((s) => s.omisiones > 0);
  if (series.length === 0) return null;
  return (
    <span className={clases("flex flex-col gap-0.5", className)} data-marca-omisiones="">
      {series.map((s) => (
        <span
          key={s.id}
          className="inline-flex items-center gap-1.5 text-pie text-texto-secundario"
        >
          <Icono
            nombre="repetir"
            tamano={13}
            grosor={2.2}
            className="shrink-0 text-naranja-texto"
          />
          <span className="min-w-0 truncate">
            <span className="font-medium text-texto">{s.nombre}</span> · {marcaDeOmisiones(s)}
          </span>
        </span>
      ))}
    </span>
  );
}

// ── Ficha: la tira y los controles ───────────────────────────────────────────────

const PUNTO: Record<string, string> = {
  hecha: "bg-verde",
  no_realizada: "bg-naranja",
  cancelada: "bg-relleno-fuerte",
  terminada: "bg-relleno-fuerte",
};

function quienYCuando(v: VueltaDeSerie): string {
  if (v.resultado === null) return `vigente hasta ${fechaCorta(v.hasta)} ${hora(v.hasta)}`;
  const motivo = textoMotivo(v.motivo);
  if (v.resultado === "no_realizada")
    return motivo ? `no se hizo · ${motivo}` : "no se hizo en su periodo";
  const por = v.por?.nombre ? ` · ${v.por.nombre}` : "";
  return v.cerrada_en ? `${fechaCorta(v.cerrada_en)} ${hora(v.cerrada_en)}${por}` : por.slice(3);
}

/** «Se repite»: la sección de la ficha con cada serie del paciente. */
export function SeccionSeries({
  estanciaId,
  version,
  alVerEvolucion,
}: {
  estanciaId: string;
  version: string;
  /** Abre la evolución de fotos de la serie (f1): el mismo visor que en completados. */
  alVerEvolucion?: (serieId: string) => void;
}) {
  const {
    valor: series,
    error,
    recargar,
  } = useParteDeFicha(estanciaId, "series", version, { enVivo: false });
  const [cambio, setCambio] = useState<ResumenSerie | null>(null);
  const [verTerminadas, setVerTerminadas] = useState(false);
  const aviso = error ? (
    <ErrorDeLectura que="lo que se repite" error={error} alReintentar={recargar} />
  ) : null;
  if (!series || series.length === 0) return aviso;
  const vivas = series.filter((s) => s.estado !== "terminada");
  const terminadas = series.filter((s) => s.estado === "terminada");
  const mostrar = verTerminadas ? series : vivas;
  return (
    <>
      {aviso}
      <Lista titulo={`Se repite · ${vivas.length}`}>
        {mostrar.map((s) => {
          const tira = s.tira ?? [];
          const marca = marcaDeOmisiones(s);
          return (
            <li
              key={s.id}
              className="flex flex-col gap-2 px-4 py-3"
              data-serie={s.id}
              data-serie-estado={s.estado}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-acento-suave text-acento">
                  <Icono nombre="repetir" tamano={16} grosor={2.2} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-cuerpo text-texto">{s.nombre}</span>
                  <span className="text-pie text-texto-secundario">
                    {[
                      ETIQUETA_FRECUENCIA[s.frecuencia],
                      textoHasta(s),
                      s.exige_foto ? "con foto" : null,
                      s.asignada_a ? `para ${s.asignada_a.nombre}` : null,
                      s.estado === "pausada" ? "en pausa" : null,
                      s.estado === "terminada" ? "terminó" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {marca ? (
                    <span
                      className="text-pie font-medium text-naranja-texto"
                      data-omisiones={s.omisiones}
                    >
                      {marca}
                    </span>
                  ) : null}
                </span>
                {s.estado !== "terminada" ? (
                  <button
                    type="button"
                    onClick={() => setCambio(s)}
                    aria-label={`Opciones de «${s.nombre}»`}
                    className="boton-resorte inline-flex h-8 items-center rounded-full px-3 text-subencabezado text-acento"
                    data-opciones-serie=""
                  >
                    Cambiar
                  </button>
                ) : null}
              </div>
              {tira.length ? (
                <ol className="flex flex-col gap-1 pl-10" aria-label="Vueltas">
                  {[...tira]
                    .reverse()
                    .slice(0, 7)
                    .map((v) => (
                      <li
                        key={v.numero}
                        className="flex items-center gap-2 text-pie text-texto-secundario"
                        data-vuelta={v.numero}
                        data-resultado={v.resultado ?? "vigente"}
                      >
                        <span
                          aria-hidden="true"
                          className={clases(
                            "size-2 shrink-0 rounded-full",
                            v.resultado ? PUNTO[v.resultado] : "bg-acento-solido",
                          )}
                        />
                        <span className="w-14 shrink-0 text-texto">{fechaCorta(v.desde)}</span>
                        <span className="min-w-0 flex-1 truncate">
                          <span className="text-texto">
                            {v.resultado ? TEXTO_RESULTADO[v.resultado] : "Vigente"}
                          </span>{" "}
                          · {quienYCuando(v)}
                        </span>
                        {v.fotos?.length && alVerEvolucion ? (
                          <button
                            type="button"
                            onClick={() => alVerEvolucion(s.id)}
                            className="inline-flex shrink-0 items-center gap-1 text-acento"
                            aria-label={`Ver la foto de la vuelta ${v.numero}`}
                          >
                            <Icono nombre="camara" tamano={14} grosor={2.2} />
                            {v.fotos.length}
                          </button>
                        ) : null}
                      </li>
                    ))}
                </ol>
              ) : null}
            </li>
          );
        })}
      </Lista>
      {terminadas.length ? (
        <button
          type="button"
          onClick={() => setVerTerminadas((v) => !v)}
          className="-mt-2 self-start px-4 text-pie text-acento"
        >
          {verTerminadas
            ? "Ocultar las que terminaron"
            : `Ver las que terminaron · ${terminadas.length}`}
        </button>
      ) : null}
      <CambiarSerie
        serie={cambio}
        alCerrar={() => setCambio(null)}
        alCambiar={() => {
          setCambio(null);
          recargar();
        }}
      />
    </>
  );
}

/** Pausar, reanudar, cambiar la frecuencia o terminar (queda quién y cuándo). */
function CambiarSerie({
  serie,
  alCerrar,
  alCambiar,
}: {
  serie: ResumenSerie | null;
  alCerrar: () => void;
  alCambiar: () => void;
}) {
  const piso = usePiso();
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();
  const [de, setDe] = useState<string | null>(null);
  // «En pausa» se ve movido en el acto; si la base dice que no, regresa (m3).
  const [enPausa, setEnPausa] = useState(false);
  // «Terminar» no se deshace: pide confirmación en el sitio (Ángel, 6 dic: «que pregunte antes»).
  const [confirmar, setConfirmar] = useState(false);
  // La hoja existe para cambiar esto: «Cada cuánto» empieza abierto y elegir sigue de un toque.
  const renglones = useRenglonAbierto(serie !== null, "cada");
  if ((serie?.id ?? null) !== de) {
    setDe(serie?.id ?? null);
    setError(null);
    setEnPausa(serie?.estado === "pausada");
    setConfirmar(false);
  }
  function hacer(
    accion: "pausar" | "reanudar" | "frecuencia" | "terminar",
    frecuencia: FrecuenciaSerie | null = null,
  ) {
    if (!serie) return;
    if (accion === "pausar" || accion === "reanudar") setEnPausa(accion === "pausar");
    guardarAccion(
      iniciar,
      {
        nombre: "Cambiar lo que se repite",
        sobre: `serie:${serie.id}`,
        accion: enOrden(cambiarSerieAccion, {
          de: () => serie.vigente?.pendiente_id,
          cierra: false,
        }),
        args: (clave) => [serie.id, accion, frecuencia, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          setEnPausa(serie.estado === "pausada");
          return;
        }
        piso.avisar({
          titulo:
            accion === "pausar"
              ? "Serie en pausa"
              : accion === "reanudar"
                ? "Serie reanudada"
                : accion === "terminar"
                  ? "Serie terminada"
                  : `Ahora ${ETIQUETA_FRECUENCIA[frecuencia!].toLowerCase()}`,
          mensaje:
            accion === "frecuencia"
              ? `${serie.nombre} · a partir de la siguiente vuelta`
              : serie.nombre,
          icono: "repetir",
          tono: "acento",
        });
        alCambiar();
      },
      () => setEnPausa(serie.estado === "pausada"),
    );
  }
  return (
    <Modal
      abierto={serie !== null}
      alCerrar={alCerrar}
      titulo={serie?.nombre ?? ""}
      descripcion={
        serie ? `${ETIQUETA_FRECUENCIA[serie.frecuencia]} · ${textoHasta(serie)}` : undefined
      }
      tamano="chico"
      acciones={
        <Boton variante="gris" onClick={alCerrar} disabled={guardando}>
          Cerrar
        </Boton>
      }
    >
      {serie ? (
        <div className="flex flex-col gap-3 pb-1" data-cambiar-serie="">
          {/* Un grupo (m3): «Cada cuánto» con su lista en el sitio y «En pausa» (interruptor). */}
          <GrupoAjustes>
            <RenglonElegir
              clave="cada"
              etiqueta="Cada cuánto"
              valor={ETIQUETA_FRECUENCIA[serie.frecuencia]}
              resaltado
              renglones={renglones}
              deshabilitado={guardando}
            >
              <ListaDeOpciones
                etiqueta="Cada cuánto"
                elegida={serie.frecuencia}
                deshabilitado={guardando}
                alElegir={(v) => {
                  const f = v as FrecuenciaSerie;
                  // La de ahora no se vuelve a guardar: solo cierra la lista.
                  if (f === serie.frecuencia) return renglones.cerrar();
                  hacer("frecuencia", f);
                }}
                opciones={FRECUENCIAS.map((f) => ({
                  valor: f,
                  titulo: ETIQUETA_FRECUENCIA[f],
                  datos: { "data-cambiar-frecuencia": f },
                }))}
              />
            </RenglonElegir>
            <RenglonInterruptor
              etiqueta="En pausa"
              checked={enPausa}
              disabled={guardando}
              onChange={(e) => hacer(e.currentTarget.checked ? "pausar" : "reanudar")}
              data-pausar-serie=""
            />
          </GrupoAjustes>
          <p className="px-4 text-pie text-texto-secundario">
            Cada cuánto aplica desde la siguiente vuelta. En pausa no salen vueltas ni cuentan
            omisiones. Al egreso termina sola.
          </p>
          {/* Aparte y en rojo, para no tocarlo por error; antes de terminar, pregunta en el sitio. */}
          <GrupoAjustes>
            {confirmar ? (
              <>
                <p
                  role="alert"
                  data-confirmar-terminar=""
                  className="px-4 py-2.5 text-pie text-pretty text-texto-secundario"
                >
                  ¿Terminar «{serie.nombre}»? Ya no nacen más vueltas y no se puede deshacer.
                </p>
                <RenglonAccion
                  etiqueta="Sí, terminar"
                  tono="rojo"
                  onClick={() => hacer("terminar")}
                  deshabilitado={guardando}
                  data-terminar-serie-si=""
                />
                <RenglonAccion
                  etiqueta="Cancelar"
                  onClick={() => setConfirmar(false)}
                  deshabilitado={guardando}
                  data-terminar-serie-no=""
                />
              </>
            ) : (
              <RenglonAccion
                etiqueta="Terminar serie"
                tono="rojo"
                onClick={() => setConfirmar(true)}
                deshabilitado={guardando}
                data-terminar-serie=""
              />
            )}
          </GrupoAjustes>
          {error ? (
            <p role="alert" className="px-4 text-pie text-rojo-texto">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

// ── Tablero del jefe ─────────────────────────────────────────────────────────────

/** Omisiones de las series del piso: cuántas y en qué camas (sin rehacer el tablero). */
export function ResumenSeriesJefe({
  alAbrir,
  className,
}: {
  alAbrir?: (estanciaId: string) => void;
  className?: string;
}) {
  const { lista } = useSeriesDelPiso();
  if (!lista || lista.length === 0) return null;
  const conOmision = lista.filter((s) => s.racha > 0);
  const omisiones = lista.reduce((n, s) => n + s.omisiones, 0);
  return (
    <section className={clases("flex flex-col gap-2", className)} data-series-jefe="">
      <h3 className="flex items-center gap-2 text-subencabezado font-semibold text-texto">
        <Icono nombre="repetir" tamano={16} grosor={2.2} className="text-acento" />
        Se repiten · {lista.length}
      </h3>
      <p className="text-pie text-texto-secundario">
        {conOmision.length
          ? `${conOmision.length === 1 ? "1 no se hizo" : `${conOmision.length} no se hicieron`} en su último periodo · ${omisiones} ${omisiones === 1 ? "omisión" : "omisiones"} en total`
          : "Todas al día"}
      </p>
      {conOmision.length ? (
        <ul className="flex flex-col gap-1">
          {conOmision.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={!alAbrir}
                onClick={() => alAbrir?.(s.estancia_id)}
                className="flex w-full items-center gap-2 text-left text-pie"
                data-serie-omitida={s.cama ?? ""}
              >
                <span className="w-12 shrink-0 font-semibold text-texto">{s.cama ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate text-texto-secundario">
                  {s.nombre} · {marcaDeOmisiones(s)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** En el tablero del jefe (fuera del marco del piso): lee por su cuenta y abre la ficha. */
export function SeriesDelTablero() {
  const router = useRouter();
  return (
    <ProveedorSeries vigilar>
      <ResumenSeriesJefe
        className="px-4 pt-2.5 pb-3 shadow-[inset_0_0.5px_0_var(--color-separador)] md:px-3.5"
        alAbrir={(e) => router.push(`/censo?paciente=${encodeURIComponent(e)}`)}
      />
    </ProveedorSeries>
  );
}
