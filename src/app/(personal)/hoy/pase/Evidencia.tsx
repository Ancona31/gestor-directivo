"use client";

/**
 * «Evidencia reciente» en la tarjeta del pase (n2; Ángel, 8 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/tarjeta-del-pase.html; origen en
 * docs/especificacion/origen/tarjeta-del-pase.md): «las fotos de evidencia más recientes deben de
 * estar vistas en el pase para que en el pase se vea la evolución».
 *
 *  - `ProveedorEvidencia`: lee los METADATOS (adjuntos, series con foto y el último pase) de la
 *    tarjeta visible y de sus dos vecinas, para que la tira ya esté en su lugar al deslizar (sin
 *    brinco). Leer metadatos no abre ninguna foto. Se vuelve a leer cuando ESE paciente cambia
 *    (en vivo, l1) o con una foto guardada aquí; mientras llega, se queda lo anterior.
 *  - `TiraEvidencia`: hasta 4 miniaturas y «+N». Solo la tarjeta visible tiene las suyas, que llegan
 *    con sus datos en la misma respuesta (1304; quedan en la bitácora como «miniatura»). Abrir una en
 *    grande baja la imagen completa y queda como «ver». Los PDF, sin miniatura, se dibujan abriendo el
 *    archivo y comparten esa apertura con el visor (`ProveedorImagenes`).
 *  - Un toque abre el visor ÚNICO de f1 (`VisorFotos`): se desliza entre toda la evidencia y, si
 *    la foto es de una serie, «Ver evolución» abre la evolución de f1 sin salir del pase.
 *  - `HojaEvidencia`: «+N» abre todo, agrupado (Radiografías, Series activas, Desde el último pase).
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { clases, Icono, Modal } from "@/componentes/ui";
import { CLASE_BOTON_VISOR, VisorFotos } from "@/componentes/censo/fotos/Galeria";
import { ProveedorImagenes, useImagen, useVisible } from "@/componentes/censo/fotos/imagenes";
import { crearMiniaturas } from "@/componentes/censo/fotos/miniaturas";
import { ContextoMiniaturas, useMiniatura } from "@/componentes/censo/fotos/useMiniatura";
import { versionDe } from "@/lib/en-vivo/aplicador";
import { leerApi } from "@/lib/navegacion/leer-api";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import type { Miniaturas } from "@/lib/dominio/censo/miniaturas";
import type { RelojDelServicio } from "@/lib/dominio/evolucion-fotos";
import {
  cuadrosDeEvidencia,
  evidenciaDelPase,
  tiraDeEvidencia,
  TITULO_GRUPO,
  type DatosEvidencia,
  type ElementoEvidencia,
  type GrupoEvidencia,
} from "@/lib/dominio/pase/evidencia";
import { usePiso } from "../../_piso/contexto";
import { useEnVivoDelPiso } from "../../_piso/EnVivo";
import { HojaEvolucion } from "../../_piso/EvolucionDeFotos";

/** Resolución de la miniatura (las fotos de pendiente son PDF de una hoja). */
const PPP_MINIATURA = 96;

// ── Lectura: la tarjeta visible y sus vecinas ─────────────────────────────────────

const ContextoEvidencia = createContext<ReadonlyMap<string, DatosEvidencia>>(new Map());

async function leerEvidencia(estancia: string, conMiniaturas: boolean) {
  const r = await leerApi(
    `/api/censo/evidencia?estancia=${estancia}${conMiniaturas ? "&miniaturas=1" : ""}`,
  );
  return ((await r.json()) as { valor: DatosEvidencia & { miniaturas: Miniaturas } }).valor;
}

export function ProveedorEvidencia({
  ids,
  children,
}: {
  /** La tarjeta a la vista, primero; luego sus vecinas. */
  ids: readonly string[];
  children: ReactNode;
}) {
  const piso = usePiso();
  const { versiones } = useEnVivoDelPiso();
  const [datos, setDatos] = useState<ReadonlyMap<string, DatosEvidencia>>(() => new Map());
  // Qué versión se pidió de cada paciente (para no pedir dos veces la misma).
  const pedidas = useRef(new Map<string, string>());
  const clave = ids.join(" ");
  // Las miniaturas de la tarjeta a la vista. Al dejar de verse se sueltan; si se vuelve a ella, se
  // piden (y se registran) otra vez.
  const aLaVista = ids[0] ?? null;
  const [visita, setVisita] = useState(() => ({ de: aLaVista, miniaturas: crearMiniaturas() }));
  let deEsta = visita;
  if (visita.de !== aLaVista) {
    deEsta = { de: aLaVista, miniaturas: crearMiniaturas() };
    setVisita(deEsta);
  }
  // Con miniaturas solo la primera lectura de la visita: un cambio en vivo no las vuelve a mandar.
  const conMiniaturas = useRef<typeof deEsta | null>(null);
  useEffect(() => {
    let vigente = true;
    for (const id of clave ? clave.split(" ") : []) {
      const version = `${versionDe(versiones, id)}:${piso.versionFotos}`;
      if (pedidas.current.get(id) === version) continue;
      pedidas.current.set(id, version);
      const primera = id === deEsta.de && conMiniaturas.current !== deEsta;
      if (primera) conMiniaturas.current = deEsta;
      leerEvidencia(id, primera).then(
        ({ miniaturas, ...leido }) => {
          if (!vigente && pedidas.current.get(id) !== version) return;
          deEsta.miniaturas.sembrar(miniaturas);
          setDatos((m) => new Map(m).set(id, leido));
        },
        () => {
          // Sin respuesta: se queda lo anterior y se reintenta con el siguiente cambio.
          if (pedidas.current.get(id) === version) pedidas.current.delete(id);
          if (primera) conMiniaturas.current = null;
        },
      );
    }
    return () => {
      vigente = false;
    };
  }, [clave, versiones, piso.versionFotos, deEsta]);
  // La sesión se bloqueó o cambió de persona: no queda nada de los pacientes.
  useEffect(
    () =>
      alCerrarseLaSesion(() => {
        deEsta.miniaturas.soltar();
        pedidas.current.clear();
        setDatos(new Map());
      }),
    [deEsta],
  );
  return (
    <ContextoEvidencia.Provider value={datos}>
      <ContextoMiniaturas.Provider value={deEsta.miniaturas}>
        {children}
      </ContextoMiniaturas.Provider>
    </ContextoEvidencia.Provider>
  );
}

/** La evidencia de un paciente, ya en orden (vacía si aún no llega o no hay fotos). */
export function useEvidencia(
  estanciaId: string,
  reloj: RelojDelServicio,
): { elementos: ElementoEvidencia[]; datos: DatosEvidencia | null } {
  const mapa = useContext(ContextoEvidencia);
  const datos = mapa.get(estanciaId) ?? null;
  const { hoy, zona } = reloj;
  const elementos = useMemo(
    () => (datos ? evidenciaDelPase(datos, { hoy, zona }) : []),
    [datos, hoy, zona],
  );
  return { elementos, datos };
}

// ── La tira de la tarjeta ─────────────────────────────────────────────────────────

const ROTULO =
  "flex items-baseline justify-between text-leyenda-2 font-bold tracking-[0.05em] text-texto-terciario uppercase";

export function TiraEvidencia({
  estanciaId,
  paciente,
  cama,
  reloj,
  actual,
  mesa,
}: {
  estanciaId: string;
  paciente: string;
  cama: string;
  reloj: RelojDelServicio;
  /** La tarjeta de en medio: la única que abre sus miniaturas. */
  actual: boolean;
  mesa: boolean;
}) {
  const piso = usePiso();
  const { elementos, datos } = useEvidencia(estanciaId, reloj);
  const [visor, setVisor] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [serie, setSerie] = useState<string | null>(null);
  const zona = datos?.evolucion?.zona ?? reloj.zona;
  const cuadros = useMemo(() => cuadrosDeEvidencia(elementos, zona), [elementos, zona]);
  // Solo aparece si hay fotos (Ángel: «sin fotos, la tarjeta queda igual que hoy»).
  if (!elementos.length) return null;
  const { visibles, resto } = tiraDeEvidencia(elementos);
  const evolucion = datos?.evolucion ?? null;
  const serieAbierta = serie ? (evolucion?.series.find((s) => s.id === serie) ?? null) : null;
  const porClave = new Map(elementos.map((e) => [e.clave, e]));
  const abrir = (clave: string) => setVisor(clave);
  return (
    // Lo abierto se comparte entre la miniatura, el visor, «todas» y la evolución; al dejar de ser
    // la tarjeta visible se libera y la próxima vez se vuelve a pedir (y a registrar).
    <ProveedorImagenes activo={actual}>
      <div data-evidencia="" className="flex flex-col gap-[5px]">
        <div className={ROTULO}>
          <span>Evidencia reciente · {elementos.length}</span>
        </div>
        <div
          className={clases(
            "grid gap-1.5",
            mesa ? "grid-cols-[repeat(5,minmax(0,5.5rem))] gap-2.5" : "grid-cols-5",
          )}
        >
          {visibles.map((e) => (
            <MiniEvidencia
              key={e.clave}
              e={e}
              mesa={mesa}
              cargar={actual}
              tabIndex={actual ? 0 : -1}
              alAbrir={() => abrir(e.clave)}
            />
          ))}
          {resto > 0 ? (
            <button
              type="button"
              tabIndex={actual ? 0 : -1}
              data-evidencia-todas=""
              aria-label={`Ver toda la evidencia: ${elementos.length}`}
              onClick={() => setTodas(true)}
              className="boton-resorte flex min-w-0 flex-col text-left"
            >
              <span
                className={clases(
                  "grid aspect-square w-full place-items-center rounded-[10px] bg-relleno font-[family-name:var(--font-redondeada)] font-bold text-acento tabular-nums",
                  mesa ? "text-[24px]" : "text-[20px]",
                )}
              >
                +{resto}
              </span>
              <b className={clases(ETIQUETA_MINI, "text-texto")}>Ver todo</b>
              <small className={clases(ETIQUETA_MINI, "font-normal text-texto-secundario")}>
                {elementos.length} en total
              </small>
            </button>
          ) : null}
        </div>
      </div>
      <HojaEvidencia
        abierto={todas}
        alCerrar={() => setTodas(false)}
        elementos={elementos}
        paciente={paciente}
        cama={cama}
        alAbrir={abrir}
      />
      <VisorFotos
        cuadros={cuadros}
        abierto={visor}
        alCerrar={() => setVisor(null)}
        alCambiar={setVisor}
        esJefe={piso.esJefe}
        nombre={`Evidencia de ${paciente}`}
        accionesExtra={(c) => {
          const s = porClave.get(c.clave)?.serie;
          return s ? (
            <button
              type="button"
              data-ver-evolucion-pase=""
              className={CLASE_BOTON_VISOR}
              onClick={() => {
                setVisor(null);
                setTodas(false);
                setSerie(s.id);
              }}
            >
              Ver evolución
            </button>
          ) : null;
        }}
      />
      <HojaEvolucion
        serie={serieAbierta}
        reloj={evolucion ? { hoy: evolucion.hoy, zona: evolucion.zona } : null}
        alCerrar={() => setSerie(null)}
      />
    </ProveedorImagenes>
  );
}

const ETIQUETA_MINI = "block truncate text-leyenda-2 font-semibold";

function etiquetaDe(e: ElementoEvidencia): string {
  return [
    e.titulo,
    e.falta ? e.falta.largo.toLowerCase() : null,
    e.nuevo ? "nuevo desde el último pase" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function MiniEvidencia({
  e,
  mesa,
  cargar,
  tabIndex,
  alAbrir,
}: {
  e: ElementoEvidencia;
  mesa: boolean;
  /** Abre la imagen (solo la tarjeta visible o la hoja abierta). */
  cargar: boolean;
  tabIndex?: number;
  alAbrir: () => void;
}) {
  const [ref, visible] = useVisible<HTMLSpanElement>();
  const mini = useMiniatura(e.adjunto, cargar && visible);
  // Un PDF, o una foto que aún no tiene miniatura: se dibuja abriendo el archivo, como siempre.
  const carga = useImagen(e.adjunto, cargar && visible && mini.falta, PPP_MINIATURA);
  const src = mini.src ?? carga?.url;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={alAbrir}
      aria-label={etiquetaDe(e)}
      data-evidencia-mini={e.grupo}
      data-nuevo={e.nuevo ? "" : undefined}
      data-falta={e.falta ? "" : undefined}
      className="boton-resorte flex min-w-0 flex-col text-left"
    >
      <span
        ref={ref}
        data-miniatura={src ? "lista" : "cargando"}
        className={clases(
          "relative block aspect-square w-full overflow-hidden rounded-[10px] bg-relleno text-texto-terciario",
          e.falta && "outline-2 -outline-offset-2 outline-sistema-naranja",
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (data: o blob:)
          <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
            <Icono nombre={e.adjunto.tipo === "estudio" ? "radiografia" : "camara"} tamano={18} />
          </span>
        )}
        {e.nuevo ? (
          <i
            aria-hidden="true"
            data-punto-nuevo=""
            className="absolute top-[5px] right-[5px] size-[9px] rounded-full bg-sistema-azul shadow-[0_0_0_2px_rgb(255_255_255/0.9)]"
          />
        ) : null}
        {e.falta ? (
          <span
            aria-hidden="true"
            className={clases(
              "absolute inset-x-0 bottom-0 truncate bg-sistema-naranja/95 px-0.5 text-center font-bold whitespace-nowrap text-[#1d1200] @container",
              mesa ? "text-[11px] leading-[18px]" : "text-[9.5px] leading-[15px]",
            )}
          >
            {mesa ? (
              // El texto largo solo si cabe en una línea (miniaturas anchas del iPad horizontal y la
              // computadora); en las angostas, el corto.
              <>
                <span className="hidden @[5.25rem]:inline">{e.falta.largo}</span>
                <span className="@[5.25rem]:hidden">{e.falta.corto}</span>
              </>
            ) : (
              e.falta.corto
            )}
          </span>
        ) : null}
      </span>
      <b
        className={clases(ETIQUETA_MINI, "mt-1 text-texto", mesa && "text-leyenda leading-[15px]")}
      >
        {e.que}
      </b>
      <small
        className={clases(
          ETIQUETA_MINI,
          "font-normal",
          e.falta ? "font-semibold text-naranja-texto" : "text-texto-secundario",
          mesa && "text-leyenda leading-[15px]",
        )}
      >
        {e.cuando}
      </small>
    </button>
  );
}

// ── «+N»: todo, agrupado ──────────────────────────────────────────────────────────

const GRUPOS: GrupoEvidencia[] = ["rx", "serie", "nuevo"];

function HojaEvidencia({
  abierto,
  alCerrar,
  elementos,
  paciente,
  cama,
  alAbrir,
}: {
  abierto: boolean;
  alCerrar: () => void;
  elementos: readonly ElementoEvidencia[];
  paciente: string;
  cama: string;
  alAbrir: (clave: string) => void;
}) {
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Evidencia reciente"
      descripcion={`${paciente} · ${cama} · ${elementos.length} ${elementos.length === 1 ? "elemento" : "elementos"}`}
      tamano="mediano"
    >
      <div data-hoja-evidencia="" className="flex flex-col pb-4">
        {GRUPOS.map((g) => {
          const xs = elementos.filter((e) => e.grupo === g);
          if (!xs.length) return null;
          return (
            <section key={g} aria-label={TITULO_GRUPO[g]} data-grupo-evidencia={g}>
              <h3 className="mx-0.5 mt-4 mb-2 text-pie font-semibold tracking-[0.05em] text-texto-secundario uppercase first:mt-1">
                {TITULO_GRUPO[g]}
              </h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2.5">
                {xs.map((e) => (
                  <MiniEvidencia
                    key={e.clave}
                    e={e}
                    mesa={false}
                    cargar={abierto}
                    alAbrir={() => alAbrir(e.clave)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
