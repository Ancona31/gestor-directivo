"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  clases,
  Icono,
  IconoRecuadro,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import {
  cambiarSeccion,
  cambiarTodas,
  CLAVE_ALMACEN_FICHA,
  escribirPreferenciaFicha,
  leerPreferenciaFicha,
  seccionAbierta,
  type PreferenciaFicha,
  type SeccionFicha,
} from "@/lib/dominio/secciones-ficha";

/**
 * Secciones plegables de la ficha (Ángel, 11 dic): «Protocolo prequirúrgico», «Pendientes» y
 * «Más», con el mismo gesto (tocar el encabezado), la misma flecha y el mismo resorte. Lo plegado
 * se recuerda en ESTE aparato para todos los pacientes (`localStorage`, con try/catch: sin
 * almacenamiento se pliega igual y solo no se recuerda). Las reglas, en
 * `lib/dominio/secciones-ficha.ts`.
 */

const EVENTO = "gd:ficha-secciones";
/** Lo despacha quien necesita ver algo de adentro (enlace a un pendiente, «Resolver»). */
const EVENTO_ABRIR = "gd:abrir-seccion-ficha";

function leerCrudo(): string | null {
  try {
    return window.localStorage.getItem(CLAVE_ALMACEN_FICHA);
  } catch {
    return null;
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

function guardar(p: PreferenciaFicha) {
  try {
    const valor = escribirPreferenciaFicha(p);
    if (valor) window.localStorage.setItem(CLAVE_ALMACEN_FICHA, valor);
    else window.localStorage.removeItem(CLAVE_ALMACEN_FICHA);
  } catch {
    // Navegación privada o almacenamiento lleno: se pliega igual, solo no se recuerda.
  }
  window.dispatchEvent(new Event(EVENTO));
}

export interface SeccionesFicha {
  abierta: (s: SeccionFicha) => boolean;
  /** Solo se anima lo que la persona toca; lo recordado (al cargar) o lo abierto por un enlace, no. */
  animar: (s: SeccionFicha) => boolean;
  alternar: (s: SeccionFicha) => void;
  /** Abre para ver algo de adentro sin cambiar lo recordado (la siguiente ficha sale como estaba). */
  abrirDeMomento: (s: SeccionFicha) => void;
  /** «Plegar todo» (false) o «Abrir todo» (true) de los bloques dados; se recuerda. */
  todas: (abierta: boolean, lista: readonly SeccionFicha[]) => void;
}

/**
 * Estado de las secciones de la ficha. En el servidor y al hidratar es el de fábrica (sin desajuste);
 * después se lee el aparato, sin animar. Lo abierto «de momento» vale solo para este paciente.
 */
export function useSeccionesFicha(estanciaId: string): SeccionesFicha {
  const crudo = useSyncExternalStore(suscribir, leerCrudo, () => null);
  // Lo tocado en esta visita (sirve aunque el aparato no deje guardar).
  const [local, setLocal] = useState<PreferenciaFicha | null>(null);
  const [animadas, setAnimadas] = useState<ReadonlySet<SeccionFicha>>(() => new Set());
  const [deMomento, setDeMomento] = useState<{ estancia: string; s: ReadonlySet<SeccionFicha> }>(
    () => ({ estancia: estanciaId, s: new Set() }),
  );
  const pref = useMemo(() => local ?? leerPreferenciaFicha(crudo), [local, crudo]);
  const forzadas = deMomento.estancia === estanciaId ? deMomento.s : null;
  const abierta = useCallback(
    (s: SeccionFicha) => seccionAbierta(pref, s) || Boolean(forzadas?.has(s)),
    [pref, forzadas],
  );
  return {
    abierta,
    animar: (s) => animadas.has(s),
    alternar: (s) => {
      const nueva = cambiarSeccion(pref, s, !abierta(s));
      setAnimadas((a) => new Set(a).add(s));
      setDeMomento({ estancia: estanciaId, s: new Set() });
      setLocal(nueva);
      guardar(nueva);
    },
    todas: (abiertaTodas, lista) => {
      const nueva = cambiarTodas(pref, lista, abiertaTodas);
      setAnimadas((a) => new Set([...a, ...lista]));
      setDeMomento({ estancia: estanciaId, s: new Set() });
      setLocal(nueva);
      guardar(nueva);
    },
    abrirDeMomento: (s) => {
      if (abierta(s)) return;
      setAnimadas((a) => {
        const b = new Set(a);
        b.delete(s);
        return b;
      });
      setDeMomento((d) => ({
        estancia: estanciaId,
        s: new Set(d.estancia === estanciaId ? d.s : []).add(s),
      }));
    },
  };
}

/**
 * Si `el` está dentro de una sección plegada de la ficha, la abre (de momento) y devuelve `true`:
 * quien llama espera un cuadro y vuelve a buscar. Para enlaces «en ese pendiente» y «Resolver».
 */
export function abrirSeccionQueContiene(el: Element): boolean {
  const seccion = el.closest<HTMLElement>('[data-seccion-ficha][data-abierta="no"]');
  if (!seccion) return false;
  seccion.dispatchEvent(new Event(EVENTO_ABRIR));
  return true;
}

/** Escucha la petición de abrir que llega por el DOM (ver `abrirSeccionQueContiene`). */
function useAlPedirAbrir(alAbrir: () => void) {
  const ref = useRef<HTMLElement>(null);
  const ultimo = useRef(alAbrir);
  useEffect(() => {
    ultimo.current = alAbrir;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const oir = () => ultimo.current();
    el.addEventListener(EVENTO_ABRIR, oir);
    return () => el.removeEventListener(EVENTO_ABRIR, oir);
  }, []);
  return ref;
}

/** La flecha de las tres: a la derecha, gira hacia abajo al abrir. */
export function FlechaPlegable({ abierta, animar }: { abierta: boolean; animar: boolean }) {
  return (
    <Icono
      nombre="chevron-derecha"
      tamano={17}
      grosor={2.6}
      className={clases(
        "shrink-0 text-texto-cuaternario",
        animar &&
          "transition-transform duration-(--duracion-lenta) ease-(--ease-resorte) motion-reduce:transition-none",
        abierta && "rotate-90",
      )}
    />
  );
}

/** Clases del cuerpo que crece en su lugar (rejilla de 0fr a 1fr con el resorte de la app). */
export function clasesCuerpoPlegable(abierta: boolean, animar: boolean): string {
  return clases(
    "grid",
    abierta ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
    animar &&
      (abierta
        ? "[transition:grid-template-rows_var(--duracion-lenta)_var(--ease-resorte),visibility_0s_linear_0s]"
        : "[transition:grid-template-rows_var(--duracion-lenta)_var(--ease-resorte),visibility_0s_linear_var(--duracion-lenta)]"),
  );
}

/**
 * El cuerpo que crece en su lugar con el resorte de la app (alto de 0 a su tamaño; interrumpible,
 * parte del valor actual). Plegado sale del orden de tabulación y del árbol de accesibilidad
 * (`visibility: hidden` al terminar de cerrar). Con movimiento reducido no se desplaza.
 */
function CuerpoPlegable({
  id,
  abierta,
  animar,
  children,
}: {
  id: string;
  abierta: boolean;
  animar: boolean;
  children: ReactNode;
}) {
  return (
    <div id={id} data-cuerpo-plegable="" className={clasesCuerpoPlegable(abierta, animar)}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * Un bloque de la tarjeta del paciente (antes solo «Protocolo prequirúrgico» y «Pendientes»): todos
 * con la misma forma (icono, título y su resumen, flecha), y el encabezado es el botón que abre o
 * cierra. Debajo, los renglones de siempre (`cuerpo="lista"`) o lo que el bloque traiga
 * (`cuerpo="libre"`). La región conserva su nombre (`etiqueta`) abierta o plegada; el resumen se lee
 * como descripción del botón.
 */
export function SeccionPlegableFicha({
  seccion,
  secciones,
  titulo,
  etiqueta,
  resumen,
  textoResumen,
  icono,
  color = "gris",
  cuerpo = "lista",
  montarAlAbrir = false,
  pie,
  className,
  children,
}: {
  seccion: Exclude<SeccionFicha, "mas">;
  secciones: SeccionesFicha;
  titulo: ReactNode;
  /** Nombre de la región (el de siempre: «Protocolo prequirúrgico», «Pendientes · 3»). */
  etiqueta: string;
  /** Lo que dice debajo del título (abierta o plegada, según quien llama). */
  resumen: ReactNode;
  /** El resumen en texto, para el `title` (cuando no cabe a lo ancho). */
  textoResumen?: string;
  icono?: NombreIcono;
  color?: ColorSistema;
  /** «lista»: renglones (`<li>`); «libre»: lo que traiga el bloque, con su margen. */
  cuerpo?: "lista" | "libre";
  /** Lo de adentro se monta la primera vez que se abre (lo que lee datos al montarse). */
  montarAlAbrir?: boolean;
  /** Bajo los renglones (con su margen): p. ej. «Se repite» al pie de «Pendientes». */
  pie?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const abierta = secciones.abierta(seccion);
  const animar = secciones.animar(seccion);
  const id = useId();
  const idCuerpo = `cuerpo-${seccion}-${id}`;
  const idResumen = `resumen-${seccion}-${id}`;
  const ref = useAlPedirAbrir(() => secciones.abrirDeMomento(seccion));
  // Una vez abierto, se queda montado (se pliega con su resorte sin perder lo leído).
  const [montado, setMontado] = useState(abierta || !montarAlAbrir);
  if (abierta && !montado) setMontado(true);
  return (
    <section
      ref={ref}
      aria-label={etiqueta}
      data-seccion-ficha={seccion}
      data-abierta={abierta ? "si" : "no"}
      className={clases(
        "esquina-continua flex min-w-0 scroll-mt-4 flex-col overflow-hidden rounded-[1.125rem] bg-superficie shadow-[0_0_0_0.5px_var(--separador),0_1px_3px_-1px_var(--sombra-1)]",
        className,
      )}
    >
      <h3 className="min-w-0">
        <button
          type="button"
          aria-expanded={abierta}
          aria-controls={idCuerpo}
          aria-describedby={resumen ? idResumen : undefined}
          onClick={() => secciones.alternar(seccion)}
          className="flex min-h-[3.625rem] w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left transition-colors duration-(--duracion-instante) active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave"
        >
          {icono ? (
            <IconoRecuadro icono={icono} color={color} className="size-[1.875rem]!" />
          ) : null}
          {/* El resumen va debajo del título: en el teléfono cabe entero (qué falta no se corta). */}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-encabezado font-semibold text-texto">{titulo}</span>
            {resumen ? (
              <span
                id={idResumen}
                aria-hidden="true"
                data-resumen-seccion={seccion}
                title={textoResumen}
                className="truncate text-pie text-texto-secundario"
              >
                {resumen}
              </span>
            ) : null}
          </span>
          <FlechaPlegable abierta={abierta} animar={animar} />
        </button>
      </h3>
      <CuerpoPlegable id={idCuerpo} abierta={abierta} animar={animar}>
        {!montado ? null : cuerpo === "lista" ? (
          <>
            <ul role="list" className="flex list-none flex-col border-t border-separador pl-0">
              {children}
            </ul>
            {pie ? (
              <div className="flex flex-col gap-4 px-1 pt-1 pb-3 empty:hidden">{pie}</div>
            ) : null}
          </>
        ) : (
          <div className="flex flex-col gap-4 border-t border-separador px-1 pt-3 pb-3">
            {children}
          </div>
        )}
      </CuerpoPlegable>
    </section>
  );
}
