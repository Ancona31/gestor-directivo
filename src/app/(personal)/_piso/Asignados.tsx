"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { clases, Icono, Notificacion } from "@/componentes/ui";
import {
  huella,
  marcaParaTi,
  nuevos,
  porEstancia,
  porMarcarVistos,
  renglon,
  textoAviso,
  tituloFranja,
  type AsignadoAMi,
} from "@/lib/dominio/asignados";
import { suscribirEnVivo } from "@/lib/en-vivo/conexion";
import { mirarLectura, type LecturaAlDia } from "@/lib/en-vivo/lectura-por-cambios";
import { crearRafaga } from "@/lib/en-vivo/rafaga";
import { mirarCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import { marcarVistosAccion } from "./acciones-asignados";
import { useEnVivoDelPiso } from "./EnVivo";
import { guardando, transporteDeSiempre } from "./useEnVivo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAparte, sinCambiarLoVisto } from "@/lib/navegacion/fila";

/**
 * Aviso de asignados (0595; Ángel, 5 dic: «debe de salir una alerta que diga: el jefe te asignó un
 * pendiente»; docs/especificacion/origen/aviso-de-asignados.md). Todo sale de una sola lectura,
 * `app.mis_asignados()`:
 *  - `ProveedorAsignados` (en el marco de las pantallas del piso): guarda lo asignado a quien mira
 *    y, si es residente, se entera de lo nuevo SIN recargar: oye la misma señal en vivo del servicio
 *    (0590, una conexión por pestaña, la que ya usa el pase) y, sin canal, pregunta cada 15 s con
 *    la pestaña a la vista. Lo nuevo sale como aviso («El jefe te asignó un pendiente: …») con
 *    «Ver», y la pantalla pide datos frescos.
 *  - `FranjaAsignados`: arriba de Resumen de piso, del censo y del modo pendientes.
 *  - `MarcaParaTi`: en el renglón del censo y en la tarjeta del pase.
 * No hay «marcar como leído»: lo resuelto, cancelado o reasignado deja de llegar y el conteo baja.
 * Sí queda el «visto» (0602, Ángel 6 dic): lo que el aviso o la franja abierta le muestran al
 * residente con la pestaña a la vista se manda, en un solo paquete, a `app.fn_asignados_vistos`;
 * la base pone la hora (la primera vez, no se mueve) y quien asignó lee «visto 14:32».
 */

interface ValorAsignados {
  lista: AsignadoAMi[];
  porEstancia: ReadonlyMap<string, AsignadoAMi[]>;
  ahora: string;
  /** La pantalla abre la ficha en el pendiente (si no, se va al censo). */
  registrarAbrir: (f: Abrir | null) => void;
  /** «Se le mostró al residente» (0602): marca el visto de lo que falte. */
  marcarVistos: (mostrados: readonly AsignadoAMi[]) => void;
}
type Abrir = (estanciaId: string, pendienteId: string) => void;

const VACIO: ValorAsignados = {
  lista: [],
  porEstancia: new Map(),
  ahora: "",
  registrarAbrir: () => undefined,
  marcarVistos: () => undefined,
};
const Contexto = createContext<ValorAsignados>(VACIO);

export const useAsignados = () => useContext(Contexto);

/** La pantalla dice cómo abrir la ficha en un pendiente (para el «Ver» del aviso). */
export function useAbrirAsignado(abrir: Abrir) {
  const { registrarAbrir } = useAsignados();
  const ref = useRef(abrir);
  useEffect(() => {
    ref.current = abrir;
  });
  useEffect(() => {
    registrarAbrir((e, p) => ref.current(e, p));
    return () => registrarAbrir(null);
  }, [registrarAbrir]);
}

const SONDEO_MS = 15_000;
/** Lo que se muestra en el mismo momento (aviso y franja) va junto en una sola llamada. */
const PAQUETE_VISTOS_MS = 1_000;

type Estado = {
  lista: AsignadoAMi[];
  /** Lo que ya se vio en esta pantalla (no vuelve a avisar). null: todavía no llega nada. */
  conocidos: ReadonlySet<string> | null;
  aviso: AsignadoAMi[] | null;
};
type Accion = { tipo: "llego"; lista: AsignadoAMi[] } | { tipo: "cerrar" };

function reducir(s: Estado, a: Accion): Estado {
  if (a.tipo === "cerrar") return { ...s, aviso: null };
  const ids = a.lista.map((x) => x.pendienteId);
  if (!s.conocidos) return { lista: a.lista, conocidos: new Set(ids), aviso: null };
  const n = nuevos(s.conocidos, a.lista);
  return {
    lista: a.lista,
    conocidos: new Set([...s.conocidos, ...ids]),
    aviso: n.length ? n : s.aviso,
  };
}

export function ProveedorAsignados({
  inicial,
  vigilar,
  generadoEn,
  children,
}: {
  /** Lo que leyó el servidor con la pantalla (undefined/null: se lee al montar). */
  inicial?: AsignadoAMi[] | null;
  /** Solo los residentes reciben asignaciones: a los demás no se les pregunta. */
  vigilar: boolean;
  /** Cuándo se leyó (del servidor): «hace cuánto» sin depender del reloj al pintar. */
  generadoEn: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [s, despachar] = useReducer(reducir, inicial, (i) => ({
    lista: i ?? [],
    conocidos: i ? new Set(i.map((x) => x.pendienteId)) : null,
    aviso: null,
  }));
  // Datos frescos del servidor (refresh de la pantalla): se toman como lo último que se sabe.
  const [previo, setPrevio] = useState(inicial);
  if (inicial !== previo) {
    setPrevio(inicial);
    if (inicial) despachar({ tipo: "llego", lista: inicial });
  }
  const [ahora, setAhora] = useState(generadoEn);
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date().toISOString()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const actual = useRef(huella(s.lista));
  const suyos = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    actual.current = huella(s.lista);
    suyos.current = s.conocidos && new Set(s.lista.map((a) => a.estanciaId));
  }, [s.lista, s.conocidos]);
  const abridor = useRef<Abrir | null>(null);

  // «Visto» (0602): solo el residente (quien recibe asignaciones), con la pestaña a la vista. Lo ya
  // mandado no se repite en esta pantalla; si la llamada falla, se intenta la próxima vez.
  const enviados = useRef(new Set<string>());
  const porMandar = useRef(new Set<string>());
  const reloj = useRef<number | null>(null);
  const marcarVistos = useCallback(
    (mostrados: readonly AsignadoAMi[]) => {
      if (!vigilar || document.visibilityState !== "visible") return;
      const ids = porMarcarVistos(mostrados, enviados.current);
      if (!ids.length) return;
      for (const id of ids) {
        enviados.current.add(id);
        porMandar.current.add(id);
      }
      if (reloj.current !== null) return;
      reloj.current = window.setTimeout(() => {
        reloj.current = null;
        const paquete = [...porMandar.current];
        porMandar.current.clear();
        void sinCambiarLoVisto(marcarVistosAccion, paquete)
          .catch(fallaDeAccionCallada)
          .then((ok) => {
            if (!ok) for (const id of paquete) enviados.current.delete(id);
          });
      }, PAQUETE_VISTOS_MS);
    },
    [vigilar],
  );
  useEffect(
    () => () => {
      if (reloj.current !== null) window.clearTimeout(reloj.current);
    },
    [],
  );
  // El aviso de lo nuevo, en cuanto sale.
  useEffect(() => {
    if (s.aviso) marcarVistos(s.aviso);
  }, [s.aviso, marcarVistos]);

  // Lo nuevo sin recargar: la señal en vivo del servicio (o el sondeo, sin canal).
  const sinInicial = !inicial;
  const { porCambios, cursor, conPendientes, yo } = useEnVivoDelPiso();
  const cursorRef = useRef(cursor);
  const aparte = useRef<LecturaAlDia | null>(null);
  useEffect(() => {
    cursorRef.current = cursor;
    if (inicial) aparte.current?.pintado(cursor);
  }, [cursor, inicial]);
  useEffect(() => {
    if (!vigilar || !porCambios) return;
    const esta = mirarLectura<AsignadoAMi[]>({
      clases: "asignados",
      cursor: sinInicial ? null : cursorRef.current,
      suyos: () => suyos.current,
      leer: () => leerAparte("asignadosConCursor").catch(fallaDeAccionCallada),
      recibir: (l) => {
        const cambio = huella(l) !== actual.current;
        despachar({ tipo: "llego", lista: l });
        // La página que mira los pendientes ya se está poniendo al día.
        if (cambio && !conPendientes) iniciar(() => router.refresh());
      },
      guardando,
      yo,
      mirar: mirarCambios,
    });
    aparte.current = esta;
    return () => {
      aparte.current = null;
      esta.dejar();
    };
  }, [vigilar, porCambios, sinInicial, conPendientes, yo, router]);
  useEffect(() => {
    if (!vigilar || porCambios) return;
    let vigente = true;
    let leyendo = false;
    let vivo = false;
    const leer = async () => {
      if (leyendo) return;
      leyendo = true;
      const l = await leerAparte("misAsignados").catch(fallaDeAccionCallada);
      leyendo = false;
      if (!vigente || !l) return;
      const cambio = huella(l) !== actual.current;
      despachar({ tipo: "llego", lista: l });
      // La pantalla se pone al día (la ficha ya trae el pendiente nuevo; el conteo baja).
      if (cambio) iniciar(() => router.refresh());
    };
    const rafaga = crearRafaga(() => void leer(), 1_000, 3_000);
    const quitar = suscribirEnVivo(
      {
        alAviso: () => rafaga.avisar(),
        alEstado: (v) => {
          // Reconectó: lo que pasó sin canal no llegó como aviso.
          if (v && !vivo) rafaga.avisar();
          vivo = v;
        },
      },
      transporteDeSiempre,
    );
    const sondeo = window.setInterval(() => {
      if (!vivo && document.visibilityState === "visible") void leer();
    }, SONDEO_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void leer();
    };
    document.addEventListener("visibilitychange", alVolver);
    if (sinInicial) void leer();
    return () => {
      vigente = false;
      quitar();
      rafaga.cancelar();
      window.clearInterval(sondeo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [vigilar, porCambios, sinInicial, router]);

  const valor = useMemo<ValorAsignados>(
    () => ({
      lista: s.lista,
      porEstancia: porEstancia(s.lista),
      ahora,
      registrarAbrir: (f) => {
        abridor.current = f;
      },
      marcarVistos,
    }),
    [s.lista, ahora, marcarVistos],
  );

  const aviso = s.aviso;
  const texto = aviso ? textoAviso(aviso) : null;
  const ir = (a: AsignadoAMi) => {
    if (abridor.current) abridor.current(a.estanciaId, a.pendienteId);
    else
      router.push(
        `/censo?paciente=${encodeURIComponent(a.estanciaId)}&pendiente=${encodeURIComponent(a.pendienteId)}`,
      );
  };
  return (
    <Contexto.Provider value={valor}>
      {children}
      {vigilar ? (
        <Notificacion
          visible={aviso !== null}
          alCerrar={() => despachar({ tipo: "cerrar" })}
          titulo={<span data-aviso-asignado="">{texto?.titulo ?? ""}</span>}
          mensaje={texto?.mensaje}
          icono="persona"
          tono="acento"
          duracion={10_000}
          accion={aviso ? { etiqueta: "Ver", alElegir: () => ir(aviso[0]) } : undefined}
        />
      ) : null}
    </Contexto.Provider>
  );
}

/** Cuántos renglones se ven sin desplegar. */
const VISIBLES = 3;

/**
 * Franja «El jefe te asignó N pendientes» (o «Tienes N pendientes asignados a ti: X del jefe, Y de
 * la Dra. Cámara») con la lista: qué es, cama o URG, paciente, quién lo pidió y hace cuánto. Un
 * toque lleva a la ficha en ese pendiente. Sin nada asignado, no se pinta. `plegada`: solo el
 * título, que despliega la lista (el teléfono del modo pendientes, una cosa a la vez).
 */
export function FranjaAsignados({
  alAbrir,
  plegada = false,
  className,
}: {
  alAbrir: Abrir;
  plegada?: boolean;
  className?: string;
}) {
  const { lista, ahora, marcarVistos } = useAsignados();
  const [abierta, setAbierta] = useState(!plegada);
  const [todos, setTodos] = useState(false);
  const id = useId();
  const titulo = tituloFranja(lista);
  const visibles = todos ? lista : lista.slice(0, VISIBLES);
  // Lo que la franja abierta deja leer cuenta como visto (0602); plegada, solo el título, no.
  useEffect(() => {
    if (abierta) marcarVistos(todos ? lista : lista.slice(0, VISIBLES));
  }, [abierta, todos, lista, marcarVistos]);
  if (!titulo) return null;
  const resto = lista.length - visibles.length;
  return (
    <section
      data-franja-asignados={lista.length}
      aria-label="Pendientes asignados a ti"
      className={clases(
        "esquina-continua flex min-w-0 flex-col rounded-grupo border-l-4 border-acento bg-acento-suave px-3.5 py-2.5",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => setAbierta(!abierta)}
        className="flex min-w-0 items-center gap-2 text-left"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-acento-solido text-sobre-acento"
        >
          <Icono nombre="persona" tamano={15} grosor={2.4} />
        </span>
        <b
          data-titulo-asignados=""
          className="min-w-0 flex-1 text-subencabezado font-semibold text-pretty text-texto"
        >
          {titulo}
        </b>
        <Icono
          nombre={abierta ? "chevron-arriba" : "chevron-abajo"}
          tamano={13}
          grosor={2.6}
          className="shrink-0 text-acento"
        />
      </button>
      {abierta ? (
        <ul id={id} className="mt-1.5 flex list-none flex-col pl-0">
          {visibles.map((a, i) => {
            const r = renglon(a, ahora || a.asignadaEn);
            return (
              <li
                key={a.pendienteId}
                className={clases(i > 0 && "shadow-[inset_0_0.5px_0_var(--color-separador)]")}
              >
                <button
                  type="button"
                  data-asignado={a.pendienteId}
                  onClick={() => alAbrir(a.estanciaId, a.pendienteId)}
                  className="flex w-full min-w-0 items-center gap-2 py-2 pl-9 text-left active:opacity-60"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="line-clamp-2 text-subencabezado font-semibold text-texto">
                      {r.titulo}
                    </span>
                    <span className="truncate text-pie text-texto-secundario">
                      {a.prioritario ? (
                        <span className="font-semibold text-rojo-texto">Prioritario · </span>
                      ) : null}
                      {r.detalle}
                    </span>
                  </span>
                  <Icono
                    nombre="chevron-derecha"
                    tamano={13}
                    grosor={2.4}
                    className="shrink-0 text-texto-terciario"
                  />
                </button>
              </li>
            );
          })}
          {resto > 0 || todos ? (
            <li>
              <button
                type="button"
                onClick={() => setTodos(!todos)}
                className="py-1 pl-9 text-pie font-semibold text-acento"
              >
                {todos ? "Ver menos" : `y ${resto} más`}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}

/** «Para ti · del jefe» en el renglón del censo y la tarjeta del pase, sin abrir nada. */
export function MarcaParaTi({ estanciaId, className }: { estanciaId: string; className?: string }) {
  const { porEstancia: mapa } = useAsignados();
  const texto = marcaParaTi(mapa.get(estanciaId) ?? []);
  if (!texto) return null;
  return (
    <span
      data-marca-para-ti=""
      className={clases(
        "inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-acento-suave px-1.5 text-pie leading-[18px] font-semibold whitespace-nowrap text-acento",
        className,
      )}
    >
      <Icono nombre="persona" tamano={11} grosor={2.6} />
      {texto}
    </span>
  );
}
