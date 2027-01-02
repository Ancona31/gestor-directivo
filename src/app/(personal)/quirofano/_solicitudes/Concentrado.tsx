"use client";

import { SIN_COMPLEMENTO } from "@/lib/dominio/complemento";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { BurbujaIcono, Icono, Interruptor, Notificacion, Pantalla, clases } from "@/componentes/ui";
import { noSabemos, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { SIN_RESPUESTA } from "@/lib/navegacion/leer-api";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { useAdoptarValor } from "@/componentes/ui/useAdoptarValor";
import { Desplazable } from "@/componentes/quirofano/Desplazable";
import { PalabrasEnteras } from "@/componentes/quirofano/PalabrasEnteras";
import { TelefonosContacto } from "@/componentes/quirofano/TelefonosContacto";
import { PildoraMaterial, SangreCorta } from "@/componentes/quirofano/Piezas";
import "@/componentes/quirofano/quirofano.css";
import {
  AvisoEstudios,
  BarraGuardar,
  Estudios,
  PanelEstudios,
  useEstudios,
} from "../_externa/Estudios";
import { PieCerradas, recordarLugar, restaurarLugar, useCerradas, type Lugar } from "./cerradas";
import "./solicitudes.css";
import type { ArchivoDeSolicitud } from "@/lib/datos/quirofano/solicitud-externa";
import {
  CORTO_PUNTO,
  ETIQUETA_ESTADO,
  ETIQUETA_PUNTO,
  FILTROS_VACIOS,
  MOTIVOS_QUITAR,
  OPCIONES_ESTADO,
  OPCIONES_ORDEN,
  OPCIONES_PROTOCOLO,
  ORDEN_INICIAL,
  alternarOrden,
  buscarPatologias,
  burbujaPunto,
  catalogoPatologias,
  claveDeOrden,
  coincidePatologia,
  coincideProtocolo,
  enOracion,
  esActiva,
  esPrioritaria,
  filtrosActivos,
  lineaProtocolo,
  nombrePatologia,
  opcionesMedico,
  ordenDeClave,
  ordenar,
  pasaFiltros,
  protocoloDe,
  resumen,
  textoInternado,
  type EventoSolicitud,
  type FiltroEstado,
  type FiltroProtocolo,
  type Filtros,
  type GrupoPatologia,
  type MedicoDeBase,
  type Orden,
  type SolicitudServicio,
  type TramoConcentrado,
} from "@/lib/dominio/quirofano/concentrado";
import { diasEntre, fechaCorta, fechaDiaMes, mayuscula } from "@/lib/dominio/quirofano/dia";
import { notaDeFalta, porActualizar } from "@/lib/dominio/quirofano/mis-solicitudes";
import { NOMBRE_INCAPACIDAD } from "@/lib/dominio/quirofano/incapacidad";
import {
  motivoDeRetiro,
  MOTIVO_RETIRO_MAX,
  NOMBRE_RUTA,
} from "@/lib/dominio/quirofano/solicitud-externa";
import {
  ETIQUETA_MATERIAL,
  ETIQUETA_TURNO,
  type TurnoQuirurgico,
} from "@/lib/dominio/quirofano/tipos";
import type { TipoSangre } from "@/lib/dominio/quirofano/sangre";
import {
  NOMBRE_PUNTO,
  PUNTOS_PROTOCOLO,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "@/lib/dominio/quirofano/vigencias";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import {
  abrirArchivoExterna,
  archivosDeSolicitudAccion,
  marcarSolicitudPrioritaria,
  retirarSolicitudExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import { sinCambiarLoVisto, soloLeer } from "@/lib/navegacion/fila";

export interface PropsConcentrado {
  /** Las abiertas y las cerradas de los últimos 3 meses. */
  inicial: TramoConcentrado;
  /** Hoy en la unidad («AAAA-MM-DD»). */
  hoy: string;
  /** Zona de la unidad (para las horas). */
  zona: string;
  /** Semáforo de espera del servicio (días hábiles). */
  umbralEspera: number;
  vigencias: VigenciasMeses;
  /** Los médicos de base del servicio; nulo si no se pudieron leer. */
  medicos: readonly MedicoDeBase[] | null;
  yo: { id: string | null };
  /** «Mis solicitudes»: la misma pantalla con lo propio del médico que las mandó. */
  mias?: VistaMias;
}

/**
 * Lo que cambia en «Mis solicitudes»: sin el filtro ni la columna del médico (siempre es quien
 * mira), con «Nueva solicitud», sus grupos en el teléfono y su detalle. Lo demás es lo mismo.
 */
export interface VistaMias {
  /** «Nueva solicitud», junto a los filtros. */
  nueva: ReactNode;
  /** Si no ha mandado ninguna. */
  vacia: ReactNode;
  /** La lista del teléfono: ya filtrada y ordenada. `ordenElegido`: alguien tocó «Orden». */
  tarjetas: (
    lista: SolicitudServicio[],
    ordenElegido: boolean,
    alAbrir: (cirugiaId: string) => void,
  ) => ReactNode;
  /** «Retirar solicitud», al final del panel (de 640 en adelante). */
  retirar: (s: SolicitudServicio, alRetirar: () => void) => ReactNode;
  /** El detalle en el teléfono: una hoja; con null, cerrada. */
  hoja: (s: SolicitudServicio | null, alCerrar: () => void, alRetirar: () => void) => ReactNode;
}

/** «Jue 17 dic». */
const diaCorto = (f: string) => mayuscula(fechaCorta(f));
/** «17 dic». */
const fechaMes = (f: string) => fechaCorta(f).replace(/^\S+ /, "");

function hora(instante: string | null, zona: string): string {
  if (!instante) return "";
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: zona,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(instante));
  } catch {
    return "";
  }
}

function diaEnZona(instante: string, zona: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(new Date(instante));
  } catch {
    return instante.slice(0, 10);
  }
}

const turnoDe = (t: string | null) =>
  t && t in ETIQUETA_TURNO ? ETIQUETA_TURNO[t as TurnoQuirurgico] : null;

/** Barras de desplazamiento visibles solo al desplazar (los contenedores `.cs-scr`). */
function useBarrasAlDesplazar() {
  useEffect(() => {
    const temporizadores = new WeakMap<Element, number>();
    const alDesplazar = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.classList.contains("cs-scr")) return;
      el.setAttribute("data-desplazando", "");
      window.clearTimeout(temporizadores.get(el));
      temporizadores.set(
        el,
        window.setTimeout(() => el.removeAttribute("data-desplazando"), 900),
      );
    };
    document.addEventListener("scroll", alDesplazar, true);
    return () => document.removeEventListener("scroll", alDesplazar, true);
  }, []);
}

/** El ancho en que la hoja de estilos cambia la tabla por tarjetas (solicitudes.css). */
const ANGOSTO = "(max-width: 639px)";
/** El ancho en que los filtros van en un solo renglón (solicitudes.css). */
const UN_RENGLON = "(min-width: 1200px)";
const alCambiarDe = (medida: string) => (avisar: () => void) => {
  const q = window.matchMedia(medida);
  q.addEventListener("change", avisar);
  return () => q.removeEventListener("change", avisar);
};
const suscribirAngosto = alCambiarDe(ANGOSTO);
const suscribirUnRenglon = alCambiarDe(UN_RENGLON);
const useAngosto = () =>
  useSyncExternalStore(
    suscribirAngosto,
    () => window.matchMedia(ANGOSTO).matches,
    () => false,
  );
const useUnRenglon = () =>
  useSyncExternalStore(
    suscribirUnRenglon,
    () => window.matchMedia(UN_RENGLON).matches,
    () => false,
  );

/** En el teléfono, «Mis solicitudes» empieza por la más reciente. */
const ORDEN_TELEFONO_MIAS: Orden = { clave: "fecha", dir: -1 };

/** Los conteos del teléfono: al tocarlos filtran; otra vez, quitan el filtro (maqueta, 23-dic). */
const CONTEOS = [
  { estado: "en_cola", clave: "enCola", etiqueta: "En cola" },
  { estado: "programada", clave: "programadas", etiqueta: "Programadas" },
  { estado: "suspendida", clave: "suspendidas", etiqueta: "Suspendidas" },
] as const;

/**
 * «Solicitudes de cirugía» (E4D): el concentrado de las solicitudes de consulta externa del
 * servicio para el jefe y su suplente: las abiertas siempre; las cerradas, de los últimos 3 meses y
 * «Ver más» (el buscador encuentra también las anteriores). En la computadora, una tabla que se desplaza por dentro con
 * el encabezado y la columna Paciente fijos; en el teléfono, tarjetas a toda la página (no se
 * desplaza dentro de un recuadro), los conteos que filtran al tocarlos y lo demás en una hoja.
 * Detalle al tocar (panel a la derecha; hoja desde abajo en el teléfono) con «Programar» o
 * «Reprogramar» (abre el tablero con la cirugía tomada), «Ver en el tablero» y «Quitar de la cola».
 * Con `mias`, es «Mis solicitudes» del médico (Ángel, 26-dic): la misma tabla y los mismos filtros.
 */
export function Concentrado({
  inicial,
  hoy,
  zona,
  umbralEspera,
  vigencias,
  medicos,
  yo,
  mias,
}: PropsConcentrado) {
  useBarrasAlDesplazar();
  const [f, setF] = useState<Filtros>(FILTROS_VACIOS);
  const [ordenElegido, setOrden] = useState<Orden | null>(null);
  const orden = ordenElegido ?? ORDEN_INICIAL;
  const ordenTelefono = ordenElegido ?? (mias ? ORDEN_TELEFONO_MIAS : ORDEN_INICIAL);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [patologiaAbierta, setPatologiaAbierta] = useState<"E" | "M" | null>(null);
  const [hojaFiltros, setHojaFiltros] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const cambiar = (c: Partial<Filtros>) => setF((x) => ({ ...x, ...c }));
  const cerradas = useCerradas(inicial, f.q, !!mias);
  const solicitudes = cerradas.universo;
  const caja = useRef<HTMLDivElement>(null);
  const lugar = useRef<Lugar | null>(null);
  useLayoutEffect(() => {
    restaurarLugar(caja.current, lugar.current);
    lugar.current = null;
  }, [cerradas.meses]);

  const catalogo = useMemo(() => catalogoPatologias(solicitudes), [solicitudes]);
  const lista = useMemo(
    () =>
      ordenar(
        solicitudes.filter((s) => pasaFiltros(s, f, hoy)),
        orden,
        f.estado,
      ),
    [solicitudes, f, orden, hoy],
  );
  const enTelefono = useMemo(
    () => (mias ? ordenar(lista, ordenTelefono, f.estado) : lista),
    [lista, mias, ordenTelefono, f.estado],
  );
  // Guarda el nombre del elegido: si deja de salir en las listas, el filtro sigue diciendo de quién.
  const [elegido, setElegido] = useState<{ id: string; nombre: string } | null>(null);
  const { opciones, deTodos } = useMemo(() => {
    const visibles = solicitudes.filter((s) => pasaFiltros(s, f, hoy, { medico: true }));
    return {
      deTodos: visibles.length,
      opciones: opcionesMedico({
        medicos: medicos ?? [],
        todas: solicitudes,
        visibles,
        yo,
        elegido: elegido?.id === f.medico ? elegido : null,
      }),
    };
  }, [solicitudes, f, hoy, yo, medicos, elegido]);
  const r = resumen(cerradas.cargadas, f.medico, umbralEspera);
  const nActivos = filtrosActivos(f);
  const seleccion = abierta ? (solicitudes.find((s) => s.cirugiaId === abierta) ?? null) : null;
  const limpiar = () => {
    setF((x) => ({ ...FILTROS_VACIOS, q: x.q }));
    setPatologiaAbierta(null);
  };

  // Esc: cierra el selector de patología, la hoja de filtros o el detalle (en ese orden).
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      // Con un diálogo encima (recortar una foto, la hoja del teléfono), Esc es de ese diálogo.
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (patologiaAbierta) setPatologiaAbierta(null);
      else if (hojaFiltros) setHojaFiltros(false);
      else if (abierta) setAbierta(null);
    };
    document.addEventListener("keydown", alTecla);
    return () => document.removeEventListener("keydown", alTecla);
  }, [patologiaAbierta, hojaFiltros, abierta]);

  // Al cerrar el detalle, el foco regresa a su renglón (el panel queda inerte y lo perdería).
  const ultima = useRef<string | null>(null);
  useEffect(() => {
    if (abierta) {
      ultima.current = abierta;
      return;
    }
    const id = ultima.current;
    ultima.current = null;
    const foco = document.activeElement;
    if (!id || (foco && foco !== document.body && !foco.closest("[data-detalle]"))) return;
    [...document.querySelectorAll<HTMLElement>(`[data-solicitud="${CSS.escape(id)}"]`)]
      .find((x) => x.offsetParent)
      ?.focus({ preventScroll: true });
  }, [abierta]);

  const enCliente = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const medicoElegido = opciones.find((o) => o.id === f.medico) ?? null;
  const elegirMedico = (id: string) => {
    const o = opciones.find((x) => x.id === id);
    setElegido(o ? { id: o.id, nombre: o.etiqueta } : null);
    cambiar({ medico: o?.id ?? null });
  };

  const controles = (telefono: boolean) => ({
    medico: (
      <span className="cs-pat cs-med">
        <ListaFiltro
          aria-label="Médico de base"
          title={medicoElegido?.etiqueta}
          valor={f.medico ?? ""}
          alElegir={elegirMedico}
          data-puesto={f.medico !== null ? "" : undefined}
          data-filtro-medico=""
        >
          <option value="">Todos ({deTodos})</option>
          {opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.etiqueta} ({o.n})
            </option>
          ))}
          {medicos ? null : <option disabled>No se cargaron los demás médicos</option>}
        </ListaFiltro>
        {f.medico !== null ? (
          <button
            type="button"
            className="cs-pat-x"
            aria-label="Quitar médico"
            title="Quitar médico"
            onClick={(e) => {
              // El botón desaparece: el foco se queda en el selector.
              e.currentTarget.parentElement?.querySelector("select")?.focus();
              elegirMedico("");
            }}
          >
            <Icono nombre="cruz" tamano={12} grosor={2.6} />
          </button>
        ) : null}
      </span>
    ),
    estado: (
      <ListaFiltro
        aria-label="Estado"
        valor={f.estado}
        alElegir={(v) => cambiar({ estado: v as FiltroEstado })}
        data-filtro-estado=""
      >
        {OPCIONES_ESTADO.map((o) => (
          <option key={o.valor} value={o.valor}>
            {mias && o.valor === "retirada" ? "Retiradas" : o.etiqueta}
          </option>
        ))}
      </ListaFiltro>
    ),
    toggles: (
      <>
        <button
          type="button"
          className="cs-tog"
          aria-pressed={f.rt}
          onClick={() => cambiar({ rt: !f.rt })}
          data-filtro="rt"
        >
          RT
        </button>
        <button
          type="button"
          className="cs-tog"
          aria-pressed={f.eg}
          onClick={() => cambiar({ eg: !f.eg })}
          data-filtro="eg"
        >
          EG
        </button>
        <SelectorProtocolo
          lado={telefono ? "M" : "E"}
          valor={f.protocolo}
          alElegir={(protocolo) => cambiar({ protocolo })}
          base={solicitudes.filter((s) => pasaFiltros(s, f, hoy, { protocolo: true }))}
          hoy={hoy}
        />
        {mias ? null : (
          <button
            type="button"
            className="cs-tog"
            aria-pressed={f.prioritarias}
            onClick={() => cambiar({ prioritarias: !f.prioritarias })}
            data-filtro="prioritarias"
          >
            Prioritarias
          </button>
        )}
      </>
    ),
    orden: (
      <ListaFiltro
        aria-label="Orden"
        valor={claveDeOrden(telefono ? ordenTelefono : orden)}
        alElegir={(v) => setOrden(ordenDeClave(v))}
      >
        {OPCIONES_ORDEN.map((o) => (
          <option key={claveDeOrden(o.orden)} value={claveDeOrden(o.orden)}>
            {o.etiqueta}
          </option>
        ))}
      </ListaFiltro>
    ),
    patologia: (
      <SelectorPatologia
        lado={telefono ? "M" : "E"}
        abierto={patologiaAbierta === (telefono ? "M" : "E")}
        alAbrir={(v) => setPatologiaAbierta(v ? (telefono ? "M" : "E") : null)}
        catalogo={catalogo}
        valor={f.patologia}
        alElegir={(v) => {
          cambiar({ patologia: v });
          setPatologiaAbierta(null);
        }}
        base={solicitudes.filter((s) => pasaFiltros(s, f, hoy, { patologia: true }))}
      />
    ),
  });
  // En un solo renglón, los filtros no dejan lugar: la cuenta va a la derecha del buscador. Sin el
  // filtro del médico sí cabe con ellos.
  const unRenglon = useUnRenglon() && !mias;
  const cuenta = (
    <span className="cs-cuenta cs-solo-escritorio">
      {nActivos ? (
        <button type="button" className="cs-limpiar" onClick={limpiar}>
          Quitar filtros
        </button>
      ) : null}
      <span className="cs-lbl" data-cuenta="">
        {lista.length} de {cerradas.total}
      </span>
    </span>
  );
  const escritorio = controles(false);
  const telefono = controles(true);
  const angosto = useAngosto();
  const enHoja = !!mias && angosto;
  const cerrarDetalle = () => setAbierta(null);
  const alRetirar = (s: SolicitudServicio | null) => () => {
    if (s) setAviso(`${s.paciente} · retirada`);
    setAbierta(null);
  };
  const quitable = (texto: string, quitar: Partial<Filtros>) => (
    <button key={texto} type="button" className="cs-act" onClick={() => cambiar(quitar)}>
      <span>{texto}</span>
      <i aria-hidden="true">
        <Icono nombre="cruz" tamano={11} grosor={2.6} />
      </i>
      <span className="sr-only">Quitar</span>
    </button>
  );
  // En el teléfono, «Mis solicitudes» enseña todos los filtros puestos, cada uno con su ✕.
  const puestosMias = mias
    ? [
        f.estado !== "todas" && !CONTEOS.some((c) => c.estado === f.estado)
          ? quitable(
              f.estado === "retirada"
                ? "Retiradas"
                : (OPCIONES_ESTADO.find((o) => o.valor === f.estado)?.etiqueta ?? ""),
              { estado: "todas" },
            )
          : null,
        f.rt ? quitable("RT", { rt: false }) : null,
        f.eg ? quitable("EG", { eg: false }) : null,
        f.protocolo
          ? quitable(`Protocolo · ${etiquetaProtocolo(f.protocolo)}`, { protocolo: "" })
          : null,
      ].filter(Boolean)
    : [];

  return (
    <div
      className="qx cs-alto"
      data-concentrado=""
      data-mis-solicitudes={mias ? "" : undefined}
      data-ninguna={mias && !solicitudes.length ? "" : undefined}
    >
      <Pantalla
        titulo={mias ? "Mis solicitudes" : "Solicitudes de cirugía"}
        ancho="amplio"
        compactoEscritorio
        subtitulo={
          <span className="cs-resumen" aria-live="polite" data-resumen="">
            <span className="cs-solo-escritorio">
              <b>{r.enCola}</b> en cola
            </span>
            <span className="cs-solo-escritorio">
              <b>{r.programadas}</b> {r.programadas === 1 ? "programada" : "programadas"}
            </span>
            <span className="cs-solo-escritorio">
              <b>{r.suspendidas}</b> {r.suspendidas === 1 ? "suspendida" : "suspendidas"}
            </span>
            {mias ? (
              <span className="cs-solo-telefono">Los pacientes que mandaste a programar</span>
            ) : (
              <span
                data-rojo={r.largas ? "" : undefined}
                className={r.largas ? undefined : "cs-solo-escritorio"}
              >
                <b>{r.largas}</b> con {umbralEspera} días hábiles o más
              </span>
            )}
          </span>
        }
        acciones={
          <>
            {unRenglon ? cuenta : null}
            <button
              type="button"
              className="cs-filtrar cs-solo-telefono vidrio vidrio-barra boton-resorte texto-sobre-vidrio"
              onClick={() => setHojaFiltros(true)}
              aria-haspopup="dialog"
              aria-label={
                nActivos
                  ? `Filtros y orden, ${nActivos} ${nActivos === 1 ? "puesto" : "puestos"}`
                  : "Filtros y orden"
              }
              data-abrir-filtros=""
            >
              <Icono nombre="filtro" tamano={19} grosor={2.2} />
              {nActivos ? <span className="cs-filtrar-n">{nActivos}</span> : null}
            </button>
            {mias?.nueva}
          </>
        }
        aLaDerecha={<Buscador valor={f.q} alCambiar={(q) => cambiar({ q })} />}
      >
        <div className="cs-cuerpo">
          <div className="cs-conteos" role="group" aria-label="Estado" data-conteos="">
            {CONTEOS.map((c) => (
              <button
                key={c.estado}
                type="button"
                aria-pressed={f.estado === c.estado}
                onClick={() => cambiar({ estado: f.estado === c.estado ? "todas" : c.estado })}
                data-conteo={c.estado}
              >
                <b>{r[c.clave]}</b> {c.etiqueta}
              </button>
            ))}
          </div>
          {f.medico !== null || f.patologia || puestosMias.length ? (
            <div className="cs-activos" data-activos="">
              {f.medico !== null ? (
                <button type="button" className="cs-act" onClick={() => cambiar({ medico: null })}>
                  <span>{medicoElegido?.etiqueta}</span>
                  <i aria-hidden="true">
                    <Icono nombre="cruz" tamano={11} grosor={2.6} />
                  </i>
                  <span className="sr-only">Quitar</span>
                </button>
              ) : null}
              {f.patologia
                ? quitable(nombrePatologia(catalogo, f.patologia), { patologia: "" })
                : null}
              {puestosMias}
            </div>
          ) : null}
          <div className="cs-filtros cs-solo-escritorio" data-filtros="">
            <div className="cs-fila2">
              {mias ? null : (
                <span className="cs-par">
                  <span className="cs-lbl" aria-hidden="true">
                    Médico de base
                  </span>
                  {escritorio.medico}
                </span>
              )}
              {escritorio.estado}
              {escritorio.patologia}
              {escritorio.toggles}
              <span className="cs-sep" aria-hidden="true" />
              <span className="cs-par">
                <span className="cs-lbl">Orden</span>
                {escritorio.orden}
              </span>
              {unRenglon ? null : cuenta}
            </div>
          </div>
          <div className="cs-marco">
            <Desplazable
              ref={caja}
              llenar
              claseInterior="cs-scr"
              aria-label={mias ? "Mis solicitudes" : "Solicitudes de cirugía del servicio"}
            >
              {mias && !solicitudes.length ? (
                mias.vacia
              ) : (
                <>
                  <Tabla
                    mias={!!mias}
                    lista={lista}
                    hoy={hoy}
                    zona={zona}
                    orden={orden}
                    alOrdenar={(c) => setOrden(alternarOrden(orden, c))}
                    abierta={abierta}
                    alAbrir={setAbierta}
                    alLimpiar={limpiar}
                    buscando={cerradas.buscando}
                  />
                  <div className="cs-tarjetas" data-tarjetas="">
                    {mias && enTelefono.length ? (
                      mias.tarjetas(enTelefono, ordenElegido !== null, setAbierta)
                    ) : lista.length ? (
                      lista.map((s) => (
                        <Tarjeta
                          key={s.cirugiaId}
                          s={s}
                          hoy={hoy}
                          zona={zona}
                          abierta={abierta === s.cirugiaId}
                          alAbrir={() => setAbierta(s.cirugiaId)}
                        />
                      ))
                    ) : (
                      <Vacio alLimpiar={limpiar} buscando={cerradas.buscando} />
                    )}
                  </div>
                </>
              )}
            </Desplazable>
            <PieCerradas
              c={cerradas}
              alVerMas={() =>
                cerradas.verMas(() => {
                  lugar.current = recordarLugar(caja.current);
                })
              }
            />
          </div>
        </div>
      </Pantalla>

      {/* En el body, sobre las barras del layout (la capa de la pantalla queda debajo de ellas). */}
      {enCliente
        ? createPortal(
            <div className="qx">
              <div
                className="cs-velo"
                data-abierto={(abierta && !enHoja) || hojaFiltros ? "" : undefined}
                onClick={() => {
                  setHojaFiltros(false);
                  setAbierta(null);
                }}
                aria-hidden="true"
              />
              <aside
                className="cs-det"
                role="dialog"
                aria-modal="true"
                aria-label="Detalle de la solicitud"
                data-abierto={seleccion && !enHoja ? "" : undefined}
                data-detalle=""
                data-detalle-solicitud={mias && seleccion && !enHoja ? "" : undefined}
                inert={!seleccion || enHoja}
              >
                {seleccion && !enHoja ? (
                  <Detalle
                    key={seleccion.cirugiaId}
                    s={seleccion}
                    hoy={hoy}
                    zona={zona}
                    vigencias={vigencias}
                    alCerrar={cerrarDetalle}
                    alQuitar={(motivo) =>
                      setAviso(`${seleccion.paciente} salió de la cola: ${motivo}.`)
                    }
                    propio={mias && { final: mias.retirar(seleccion, alRetirar(seleccion)) }}
                  />
                ) : null}
              </aside>
              <aside
                className="cs-det cs-hojaf"
                role="dialog"
                aria-modal="true"
                aria-label="Filtros y orden"
                data-abierto={hojaFiltros ? "" : undefined}
                data-hoja-filtros=""
                inert={!hojaFiltros}
              >
                <header className="cs-det-cab">
                  <div>
                    <h2>Filtros y orden</h2>
                  </div>
                  <button
                    type="button"
                    className="cs-cerrar"
                    aria-label="Cerrar"
                    onClick={() => setHojaFiltros(false)}
                  >
                    <Icono nombre="cruz" tamano={14} grosor={2.6} />
                  </button>
                </header>
                <div className="cs-det-cuerpo cs-scr">
                  {mias ? null : (
                    <div>
                      <h3>Médico de base</h3>
                      {telefono.medico}
                      {cerradas.anteriores && !cerradas.tambienAntes ? (
                        <p className="cs-nota cs-nota-conteo">
                          Cuentan las cerradas de los últimos {cerradas.meses} meses.
                        </p>
                      ) : null}
                    </div>
                  )}
                  <div>
                    <h3>Patología</h3>
                    {telefono.patologia}
                  </div>
                  <div>
                    <h3>Estado</h3>
                    {telefono.estado}
                  </div>
                  <div>
                    <h3>Incapacidad y protocolo</h3>
                    <div className="cs-fila2">{telefono.toggles}</div>
                  </div>
                  <div>
                    <h3>{mias ? "Orden dentro de cada grupo" : "Orden"}</h3>
                    {telefono.orden}
                  </div>
                </div>
                <div className="cs-acciones">
                  <div className="cs-acc">
                    <button type="button" className="cs-boton" onClick={limpiar}>
                      Limpiar
                    </button>
                    <button
                      type="button"
                      className="cs-boton"
                      data-tipo="principal"
                      onClick={() => setHojaFiltros(false)}
                    >
                      Ver {lista.length}
                    </button>
                  </div>
                </div>
              </aside>
            </div>,
            document.body,
          )
        : null}
      {mias?.hoja(enHoja ? seleccion : null, cerrarDetalle, alRetirar(seleccion))}
      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        mensaje={mias ? "Ya no está en la cola de la jefatura." : undefined}
        icono="exito"
        tono="verde"
      />
    </div>
  );
}

/** Una lista de los filtros. Lo elegido antes de que la página responda también cuenta. */
function ListaFiltro({
  valor,
  alElegir,
  ...resto
}: { valor: string; alElegir: (v: string) => void } & Omit<
  ComponentProps<"select">,
  "ref" | "value" | "onChange" | "className"
>) {
  const ref = useRef<HTMLSelectElement>(null);
  useAdoptarValor(ref, valor, alElegir);
  return (
    <select
      {...resto}
      ref={ref}
      className="cs-sel"
      value={valor}
      onChange={(e) => alElegir(e.target.value)}
    />
  );
}

function Buscador({ valor, alCambiar }: { valor: string; alCambiar: (q: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useAdoptarValor(ref, valor, alCambiar);
  return (
    <label className="cs-busca">
      <span className="sr-only">Buscar</span>
      <Icono nombre="lupa" tamano={16} />
      <input
        ref={ref}
        type="search"
        placeholder="Nombre, NSS, diagnóstico o cirugía"
        autoComplete="off"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        data-buscador=""
      />
      {valor ? (
        <button
          type="button"
          className="cs-x cs-cerrar"
          style={{ width: 26, height: 26 }}
          aria-label="Borrar búsqueda"
          title="Borrar búsqueda"
          onClick={() => {
            alCambiar("");
            ref.current?.focus();
          }}
        >
          <Icono nombre="cruz" tamano={11} grosor={2.6} />
        </button>
      ) : null}
    </label>
  );
}

function SelectorPatologia({
  lado,
  abierto,
  alAbrir,
  catalogo,
  valor,
  alElegir,
  base,
}: {
  lado: "E" | "M";
  abierto: boolean;
  alAbrir: (v: boolean) => void;
  catalogo: GrupoPatologia[];
  valor: string;
  alElegir: (v: string) => void;
  /** Las solicitudes con los demás filtros (para contar). */
  base: SolicitudServicio[];
}) {
  const [q, setQ] = useState("");
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  // En la computadora el panel es fijo bajo su botón (encima de la tabla, sin recortarse); se
  // cierra si la ventana cambia de tamaño. En la hoja del teléfono va en su lugar.
  useLayoutEffect(() => {
    const b = boton.current;
    const el = panel.current;
    if (!abierto || lado !== "E" || !b || !el) return;
    const r = b.getBoundingClientRect();
    const ancho = el.offsetWidth;
    el.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - ancho - 16))}px`;
    el.style.top = `${r.bottom + 6}px`;
    const cerrar = () => alAbrir(false);
    window.addEventListener("resize", cerrar);
    return () => window.removeEventListener("resize", cerrar);
  }, [abierto, lado, alAbrir]);
  useEffect(() => {
    if (!abierto) return;
    entrada.current?.focus({ preventScroll: true });
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) alAbrir(false);
    };
    document.addEventListener("pointerdown", fuera, true);
    return () => document.removeEventListener("pointerdown", fuera, true);
  }, [abierto, alAbrir]);
  const codigo = valor.slice(2);
  const cuenta = (p: string) => base.filter((s) => coincidePatologia(s, p)).length;
  const visibles = buscarPatologias(catalogo, q);
  const opcion = (
    v: string,
    contenido: ReactNode,
    n: number,
    extra: Record<string, string> = {},
  ) => (
    <button
      key={v || "todas"}
      type="button"
      role="option"
      className="cs-po"
      aria-selected={valor === v}
      data-cero={n ? undefined : ""}
      data-patologia={v || "todas"}
      onClick={() => {
        alElegir(v);
        setQ("");
      }}
      {...extra}
    >
      <span>{contenido}</span>
      <b>{n}</b>
    </button>
  );
  return (
    <span className="cs-pat" ref={raiz}>
      <button
        ref={boton}
        type="button"
        className="cs-tog"
        aria-pressed={!!valor}
        aria-expanded={abierto}
        aria-haspopup="listbox"
        onClick={() => {
          alAbrir(!abierto);
          setQ("");
        }}
        data-abrir-patologia={lado}
      >
        Patología{valor ? ` · ${codigo}` : ""}
        <Icono nombre="chevron-abajo" tamano={11} grosor={2.6} />
      </button>
      {valor ? (
        <button
          type="button"
          className="cs-pat-x"
          aria-label="Quitar patología"
          title="Quitar patología"
          onClick={() => alElegir("")}
        >
          <Icono nombre="cruz" tamano={12} grosor={2.6} />
        </button>
      ) : null}
      {abierto ? (
        <span
          ref={panel}
          className="cs-pat-panel"
          role="dialog"
          aria-label="Patología"
          data-panel-patologia=""
        >
          <input
            ref={entrada}
            type="search"
            placeholder="Buscar: cadera, M16, manguito"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar patología"
          />
          <span className="cs-pat-lista cs-scr" role="listbox" aria-label="Diagnósticos">
            {q ? null : opcion("", "Todas las patologías", base.length)}
            {visibles.map((g) =>
              g.codigos.length > 1 ||
              catalogo.find((x) => x.grupo === g.grupo)!.codigos.length > 1 ? (
                <span key={g.grupo} className="contents">
                  {opcion(
                    `g:${g.grupo}`,
                    <>
                      <span className="cs-cod">{g.grupo}</span>
                      {g.nombre}
                    </>,
                    cuenta(`g:${g.grupo}`),
                    { "data-grupo": "" },
                  )}
                  {g.codigos.map((c) =>
                    opcion(
                      `c:${c.codigo}`,
                      <>
                        <span className="cs-cod">{c.codigo}</span>
                        {c.texto}
                      </>,
                      cuenta(`c:${c.codigo}`),
                      { "data-hijo": "" },
                    ),
                  )}
                </span>
              ) : (
                opcion(
                  `c:${g.codigos[0].codigo}`,
                  <>
                    <span className="cs-cod">{g.codigos[0].codigo}</span>
                    {g.codigos[0].texto}
                  </>,
                  cuenta(`c:${g.codigos[0].codigo}`),
                )
              ),
            )}
            {visibles.length ? null : (
              <span className="cs-pnota">Ningún diagnóstico coincide.</span>
            )}
          </span>
        </span>
      ) : null}
    </span>
  );
}

const etiquetaProtocolo = (v: FiltroProtocolo) =>
  OPCIONES_PROTOCOLO.find((o) => o.valor === v)?.etiqueta ?? "";

/** Por vencer, vencido o incompleto, con cuántas hay. En la hoja del teléfono se abre en su lugar. */
function SelectorProtocolo({
  lado,
  valor,
  alElegir,
  base,
  hoy,
}: {
  lado: "E" | "M";
  valor: FiltroProtocolo;
  alElegir: (v: FiltroProtocolo) => void;
  /** Las solicitudes con los demás filtros (para contar). */
  base: SolicitudServicio[];
  hoy: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = panel.current;
    const b = boton.current;
    if (!abierto || !el || !b) return;
    if (lado === "E") {
      const r = b.getBoundingClientRect();
      el.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - el.offsetWidth - 16))}px`;
      el.style.top = `${r.bottom + 6}px`;
    }
    el.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    const cerrar = () => setAbierto(false);
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) cerrar();
    };
    window.addEventListener("resize", cerrar);
    document.addEventListener("pointerdown", fuera, true);
    return () => {
      window.removeEventListener("resize", cerrar);
      document.removeEventListener("pointerdown", fuera, true);
    };
  }, [abierto, lado]);
  const elegir = (v: FiltroProtocolo) => {
    alElegir(v);
    setAbierto(false);
    boton.current?.focus({ preventScroll: true });
  };
  const opcion = (v: FiltroProtocolo, etiqueta: string) => {
    const n = v ? base.filter((s) => coincideProtocolo(s, v, hoy)).length : null;
    return (
      <button
        key={v || "todos"}
        type="button"
        role="option"
        className="cs-po"
        aria-selected={valor === v}
        data-cero={n === 0 ? "" : undefined}
        data-protocolo={v || "todos"}
        onClick={() => elegir(v)}
      >
        <span>{etiqueta}</span>
        {n === null ? null : <b>{n}</b>}
      </button>
    );
  };
  return (
    <span
      className="cs-pat cs-prot-filtro"
      ref={raiz}
      onKeyDown={(e) => {
        if (!abierto) return;
        if (e.key === "Escape") {
          // Solo se cierra el menú: ni la hoja de filtros ni el detalle.
          e.nativeEvent.stopImmediatePropagation();
          setAbierto(false);
          boton.current?.focus({ preventScroll: true });
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const todas = [...(panel.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
          const i = todas.indexOf(document.activeElement as HTMLElement);
          const paso = e.key === "ArrowDown" ? 1 : -1;
          todas[Math.max(0, Math.min(todas.length - 1, i + paso))]?.focus();
        } else if (e.key === "Tab") setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        className="cs-tog"
        aria-pressed={!!valor}
        aria-expanded={abierto}
        aria-haspopup="listbox"
        onClick={() => setAbierto(!abierto)}
        data-filtro="protocolo"
      >
        Protocolo{valor ? ` · ${etiquetaProtocolo(valor)}` : ""}
        <Icono nombre="chevron-abajo" tamano={11} grosor={2.6} />
      </button>
      {abierto ? (
        <span
          ref={panel}
          className="cs-pat-panel"
          role="listbox"
          aria-label="Protocolo"
          data-panel-protocolo=""
        >
          {opcion("", "Todos")}
          {OPCIONES_PROTOCOLO.map((o) => opcion(o.valor, o.etiqueta))}
        </span>
      ) : null}
    </span>
  );
}

// ── Piezas de la tabla y las tarjetas ────────────────────────────────────────────────────────────

function PildoraEstado({ s }: { s: SolicitudServicio }) {
  const texto =
    s.estado === "retirada"
      ? "Retirada por el médico"
      : s.estado === "cancelada" && s.cerradaPor === "jefatura"
        ? "Quitada de la cola por la jefatura"
        : s.estado === "cancelada" && s.cerradaPor !== "urgencia"
          ? "Cancelada en el quirófano"
          : null;
  const pildora = (
    <span className="cs-pill" data-estado={s.estado}>
      {ETIQUETA_ESTADO[s.estado]}
    </span>
  );
  if (!s.motivo && !texto) return pildora;
  return (
    <BurbujaIcono
      titulo={texto ?? ETIQUETA_ESTADO[s.estado]}
      texto={s.motivo ?? undefined}
      dentroDeControl
      retardo={150}
    >
      {pildora}
    </BurbujaIcono>
  );
}

/** La marcó la jefatura: aparte de la prioridad que puso el médico. */
function PildoraPrioritaria({ s }: { s: SolicitudServicio }) {
  if (!esPrioritaria(s)) return null;
  return (
    <span className="cs-pill cs-prio" data-tono="prioritaria" data-prioritaria="">
      Prioritaria · Jefatura
    </span>
  );
}

function lineaEstado(s: SolicitudServicio, zona: string): string {
  if (s.estado === "programada" && s.fechaCirugia)
    return [diaCorto(s.fechaCirugia), turnoDe(s.turno), hora(s.inicio, zona)]
      .filter(Boolean)
      .join(" · ");
  if (s.estado === "operada" && s.operadaEl) return `El ${fechaMes(s.operadaEl)}`;
  if (s.estado === "suspendida" && s.suspendidaEl) return `Desde el ${fechaMes(s.suspendidaEl)}`;
  if ((s.estado === "retirada" || s.estado === "cancelada") && s.cerradaEl)
    return `El ${fechaMes(s.cerradaEl)}${s.cerradaPor === "jefatura" ? " · jefatura" : ""}`;
  return s.prioritaria ? "Prioritario" : "";
}

function Espera({ s, corto = false }: { s: SolicitudServicio; corto?: boolean }) {
  const n = `${s.espera}${corto ? " d" : " días háb."}`;
  if (!s.esperaCorre) {
    const hasta =
      s.estado === "programada" || s.estado === "operada" ? "que se programó" : "que se cerró";
    return (
      <BurbujaIcono
        titulo="Espera"
        texto={`Esperó ${s.espera} días hábiles hasta ${hasta}.`}
        dentroDeControl
        retardo={150}
      >
        <span className="cs-esp" data-tono="quieta" data-espera={s.espera}>
          <i />
          {n}
        </span>
      </BurbujaIcono>
    );
  }
  return (
    <BurbujaIcono
      titulo="Espera"
      texto={`${s.espera} días hábiles esperando fecha.`}
      dentroDeControl
      retardo={150}
    >
      <span className="cs-esp" data-tono={s.semaforo ?? "verde"} data-espera={s.espera}>
        <i />
        {n}
      </span>
    </BurbujaIcono>
  );
}

function Incapacidad({ s }: { s: SolicitudServicio }) {
  const i = s.incapacidad;
  if (!i)
    return (
      <BurbujaIcono titulo="Sin incapacidad" dentroDeControl retardo={150}>
        <span className="cs-pill" data-tono="sin">
          Sin
        </span>
      </BurbujaIcono>
    );
  return (
    <BurbujaIcono
      titulo={NOMBRE_INCAPACIDAD[i.tipo]}
      texto={`${i.dias} días desde el ${fechaDiaMes(i.inicio)}${i.prolongada ? " · más de 100 días" : ""}.`}
      dentroDeControl
      retardo={150}
    >
      <span
        className="cs-pill"
        data-tono={i.prolongada ? "prolongada" : i.tipo === "RT" ? "rt" : "eg"}
        data-incapacidad={i.tipo}
      >
        {i.tipo}
      </span>
    </BurbujaIcono>
  );
}

function Protocolo({
  s,
  hoy,
  solo = false,
}: {
  s: SolicitudServicio;
  hoy: string;
  solo?: boolean;
}) {
  const p = protocoloDe(s, hoy);
  const l = lineaProtocolo(p, s);
  return (
    <>
      <span className="cs-prot">
        {p.puntos.map((x) => (
          <BurbujaIcono
            key={x.punto}
            titulo={NOMBRE_PUNTO[x.punto]}
            texto={burbujaPunto(x)}
            dentroDeControl
            retardo={150}
          >
            <span className="cs-pt" data-estado={x.estado} data-punto={x.punto}>
              {CORTO_PUNTO[x.punto]}
            </span>
          </BurbujaIcono>
        ))}
      </span>
      {solo ? null : (
        <div className="cs-pmsg" data-tono={l.tono}>
          {l.texto}
        </div>
      )}
    </>
  );
}

/** Bajo el estado, en «Mis solicitudes»: los estudios que toca actualizar y lo que se anotó que falta. */
function PorHacer({ s, hoy, alAbrir }: { s: SolicitudServicio; hoy: string; alAbrir: () => void }) {
  const estudios = porActualizar(s, hoy);
  const nota = notaDeFalta(s);
  return (
    <>
      {nota ? (
        <div className="cs-est2" data-necesita="">
          Falta: {nota}
        </div>
      ) : null}
      {estudios.length ? (
        <div>
          <button
            type="button"
            className="me-tabla"
            data-actualizar-renglon=""
            onClick={(e) => {
              e.stopPropagation();
              alAbrir();
            }}
          >
            Actualizar{" "}
            {estudios.length > 2
              ? "3 estudios"
              : estudios.map((x) => CORTO_PUNTO[x.punto]).join(" y ")}
          </button>
        </div>
      ) : null}
    </>
  );
}

function Material({ s }: { s: SolicitudServicio }) {
  return (
    <>
      <div className="cs-req" data-requiere="material">
        Material:{" "}
        {s.requiereMaterial && s.material ? (
          <BurbujaIcono titulo="Material" texto={s.material.nombre} dentroDeControl retardo={150}>
            <PildoraMaterial material={s.material} />
          </BurbujaIcono>
        ) : (
          "no requiere"
        )}
      </div>
      <div className="cs-req" data-requiere="sangre">
        Sangre:{" "}
        {s.sangre ? (
          <SangreCorta
            sangre={{ paquetes: s.sangre.paquetes, tipo: s.sangre.tipo as TipoSangre }}
          />
        ) : (
          "no requiere"
        )}
      </div>
    </>
  );
}

function Vacio({ alLimpiar, buscando }: { alLimpiar: () => void; buscando: boolean }) {
  if (buscando) return <div className="cs-vacio">Buscando…</div>;
  return (
    <div className="cs-vacio" data-vacio="">
      Ninguna solicitud con estos filtros.
      <button type="button" onClick={alLimpiar}>
        Quitar filtros
      </button>
    </div>
  );
}

function Tabla({
  mias = false,
  lista,
  hoy,
  zona,
  orden,
  alOrdenar,
  abierta,
  alAbrir,
  alLimpiar,
  buscando,
}: {
  /** «Mis solicitudes»: sin el médico y con «Actualizar …» bajo el estado. */
  mias?: boolean;
  lista: SolicitudServicio[];
  hoy: string;
  zona: string;
  orden: Orden;
  alOrdenar: (c: "espera" | "incapacidad") => void;
  abierta: string | null;
  alAbrir: (id: string) => void;
  alLimpiar: () => void;
  buscando: boolean;
}) {
  const flecha = (c: "espera" | "incapacidad") =>
    orden.clave === c ? (
      <Icono nombre={orden.dir < 0 ? "chevron-abajo" : "chevron-arriba"} tamano={11} grosor={2.6} />
    ) : null;
  const aria = (c: "espera" | "incapacidad") =>
    orden.clave === c ? (orden.dir < 0 ? "descending" : "ascending") : "none";
  return (
    <table
      className="cs-tabla"
      aria-label={mias ? "Mis solicitudes" : "Solicitudes de cirugía del servicio"}
      data-tabla=""
    >
      <thead>
        <tr>
          <th className="cs-c-pac" scope="col">
            Paciente
          </th>
          <th className="cs-c-est" scope="col">
            Estado
          </th>
          {mias ? null : (
            <th className="cs-c-med" scope="col">
              Médico que solicita
            </th>
          )}
          <th className="cs-c-sol" scope="col" aria-sort={aria("espera")}>
            <button
              type="button"
              className="cs-orden"
              onClick={() => alOrdenar("espera")}
              data-ordenar="espera"
            >
              Solicitada · espera {flecha("espera")}
            </button>
          </th>
          <th className="cs-c-inc" scope="col" aria-sort={aria("incapacidad")}>
            <button
              type="button"
              className="cs-orden"
              onClick={() => alOrdenar("incapacidad")}
              data-ordenar="incapacidad"
            >
              Incapacidad {flecha("incapacidad")}
            </button>
          </th>
          <th className="cs-c-dx" scope="col">
            Diagnóstico
          </th>
          <th className="cs-c-cx" scope="col">
            Cirugía propuesta
          </th>
          <th className="cs-c-pro" scope="col">
            Protocolo
          </th>
          <th className="cs-c-mat" scope="col">
            Material · sangre
          </th>
        </tr>
      </thead>
      <tbody>
        {lista.length ? (
          lista.map((s) => (
            <tr
              key={s.cirugiaId}
              className="cs-fila"
              tabIndex={0}
              aria-selected={abierta === s.cirugiaId}
              data-cerrada={esActiva(s) ? undefined : ""}
              data-solicitud={s.cirugiaId}
              data-estado={s.estado}
              onClick={() => alAbrir(s.cirugiaId)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  alAbrir(s.cirugiaId);
                }
              }}
            >
              <td className="cs-c-pac">
                <div className="cs-nom">{s.paciente}</div>
                <div className="cs-nss">
                  {s.nss} · {s.agregado} · {s.edad} a
                </div>
              </td>
              <td className="cs-c-est">
                <PildoraEstado s={s} />
                {mias ? null : <PildoraPrioritaria s={s} />}
                {lineaEstado(s, zona) && !(!mias && esPrioritaria(s) && s.estado === "en_cola") ? (
                  <div className="cs-est2">{lineaEstado(s, zona)}</div>
                ) : null}
                {mias ? <PorHacer s={s} hoy={hoy} alAbrir={() => alAbrir(s.cirugiaId)} /> : null}
              </td>
              {mias ? null : (
                <td className="cs-c-med">
                  <div className="cs-med">{s.medico}</div>
                </td>
              )}
              <td className="cs-c-sol">
                <div className="cs-fecha">{fechaMes(s.enviadaEl)}</div>
                <Espera s={s} />
              </td>
              <td className="cs-c-inc">
                <Incapacidad s={s} />
              </td>
              <td className="cs-c-dx">
                <span className="cs-cod">{s.diagnosticoCie10}</span>
                <span className="cs-txt">{s.diagnostico}</span>
              </td>
              <td className="cs-c-cx">
                <span className="cs-cod">{s.procedimientoCie9}</span>
                <span className="cs-txt">{s.procedimiento}</span>
              </td>
              <td className="cs-c-pro">
                <Protocolo s={s} hoy={hoy} />
              </td>
              <td className="cs-c-mat">
                <Material s={s} />
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={mias ? 8 : 9} style={{ position: "static" }}>
              <Vacio alLimpiar={alLimpiar} buscando={buscando} />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function Tarjeta({
  s,
  hoy,
  zona,
  abierta,
  alAbrir,
}: {
  s: SolicitudServicio;
  hoy: string;
  zona: string;
  abierta: boolean;
  alAbrir: () => void;
}) {
  const protocolo = lineaProtocolo(protocoloDe(s, hoy), s);
  return (
    <button
      type="button"
      className="cs-tj"
      aria-current={abierta}
      onClick={alAbrir}
      data-solicitud={s.cirugiaId}
      data-estado={s.estado}
    >
      <span className="cs-tj-l1">
        <span className="cs-nom">
          <PalabrasEnteras texto={s.paciente} />
        </span>
        <PildoraEstado s={s} />
      </span>
      {esPrioritaria(s) ? (
        <span>
          <PildoraPrioritaria s={s} />
        </span>
      ) : null}
      <span className="cs-tj-cx">
        {s.procedimientoComplemento || SIN_COMPLEMENTO}{" "}
        <span className="cs-cod">{s.procedimientoCie9}</span>
      </span>
      <span className="cs-tj-l3">
        {s.estado === "programada" && s.fechaCirugia ? (
          <span>
            {[diaCorto(s.fechaCirugia), hora(s.inicio, zona)].filter(Boolean).join(" · ")}
          </span>
        ) : (
          <Espera s={s} />
        )}
        {s.incapacidad ? <Incapacidad s={s} /> : null}
        <span>{s.medico.replace(/^(dra?\.|doctora?)\s+/i, "")}</span>
      </span>
      {protocolo.tono !== "normal" ? (
        <span className="cs-tj-alerta" data-tono={protocolo.tono}>
          {protocolo.texto}
        </span>
      ) : null}
    </button>
  );
}

// ── Detalle ──────────────────────────────────────────────────────────────────────────────────────

const TEXTO_EVENTO: Record<EventoSolicitud["tipo"], string> = {
  solicitada: "Solicitada desde consulta externa",
  programada: "Programada por la jefatura",
  desprogramada: "Se le quitó la fecha",
  suspendida: "Suspendida",
  cancelada: "Cancelada en el quirófano",
  operada: "Operada",
  retirada: "Retirada por el médico",
  quitada: "Quitada de la cola por la jefatura",
};

export function Detalle({
  s,
  hoy,
  zona,
  vigencias,
  alCerrar,
  alQuitar,
  propio,
}: {
  s: SolicitudServicio;
  hoy: string;
  zona: string;
  vigencias: VigenciasMeses;
  alCerrar: () => void;
  alQuitar?: (motivo: string) => void;
  /** «Mis solicitudes»: sus estudios arriba y, al final, retirar en vez de programar. */
  propio?: { final: ReactNode };
}) {
  const telefono = useAngosto();
  const cerrar = useRef<HTMLButtonElement>(null);
  const [quitando, setQuitando] = useState(false);
  useEffect(() => {
    cerrar.current?.focus({ preventScroll: true });
  }, []);
  const p = protocoloDe(s, hoy);
  const estudios = useEstudios(s, { hoy, zona, vigencias, jefatura: !propio });
  const activa = esActiva(s);
  const i = s.incapacidad;
  const estadoTexto =
    s.estado === "programada" && s.fechaCirugia
      ? [
          diaCorto(s.fechaCirugia),
          turnoDe(s.turno) ? `turno ${turnoDe(s.turno)!.toLowerCase()}` : null,
          hora(s.inicio, zona),
          s.sala,
          s.propuesta ? "propuesta" : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : s.estado === "suspendida"
        ? [s.motivo, s.queFalta ? `Falta: ${s.queFalta}` : null].filter(Boolean).join(". ")
        : s.estado === "operada" && s.operadaEl
          ? `El ${fechaDiaMes(s.operadaEl)}`
          : s.motivo
            ? s.motivo
            : "Sin fecha";
  // Código con su nombre del catálogo y, aparte, el complemento del médico (si escribió).
  const catalogoCx = s.procedimientoCatalogo ? enOracion(s.procedimientoCatalogo) : s.procedimiento;
  const catalogoDx = s.diagnosticoCatalogo ? enOracion(s.diagnosticoCatalogo) : s.diagnostico;
  const sinFecha = s.estado === "en_cola" || s.estado === "suspendida";

  return (
    <>
      <header className="cs-det-cab">
        <div>
          <h2>
            <PalabrasEnteras texto={s.paciente} />
          </h2>
          <p>
            {s.nss} · {s.agregado} · {s.edad} años
          </p>
        </div>
        <button
          ref={cerrar}
          type="button"
          className="cs-cerrar"
          aria-label="Cerrar"
          onClick={alCerrar}
        >
          <Icono nombre="cruz" tamano={14} grosor={2.6} />
        </button>
      </header>
      <div className="cs-det-cuerpo cs-scr">
        <div className="cs-sec">
          <div className="cs-estado-big" data-estado-detalle={s.estado}>
            <PildoraEstado s={s} />
            <span>{estadoTexto}</span>
          </div>
        </div>
        {propio && activa ? (
          <div className="cs-sec">
            <PanelEstudios e={estudios} />
          </div>
        ) : null}
        {telefono ? <CirugiaTelefono s={s} /> : null}
        <div className="cs-sec">
          <dl className="cs-kv">
            {propio ? null : (
              <>
                <dt>Solicita</dt>
                <dd>{s.medico}</dd>
              </>
            )}
            {s.cirujano && s.cirujano !== s.medico ? (
              <>
                <dt>Cirujano</dt>
                <dd>{s.cirujano}</dd>
              </>
            ) : null}
            <dt>Solicitada</dt>
            <dd>{fechaDiaMes(s.enviadaEl)}</dd>
            <dt>Espera</dt>
            <dd>
              <Espera s={s} />
              {s.esperaCorre ? null : <span className="cs-nota"> (ya no corre)</span>}
            </dd>
            <dt>Incapacidad</dt>
            <dd>
              {i ? (
                <>
                  <Incapacidad s={s} /> {NOMBRE_INCAPACIDAD[i.tipo]}
                  <br />
                  <span className="cs-nota">
                    Desde el {fechaDiaMes(i.inicio)} · {i.dias} días
                    {i.prolongada ? " (más de 100)" : ""}
                  </span>
                </>
              ) : (
                "Sin incapacidad"
              )}
            </dd>
            <dt>Prioridad del médico</dt>
            <dd>{s.prioritaria ? "Prioritario" : "Puede esperar"}</dd>
            <dt>Ruta</dt>
            <dd>{NOMBRE_RUTA[s.ruta]}</dd>
            <TelefonosContacto telefonos={s.telefonos} />
            {s.vecesSuspendida ? (
              <>
                <dt>Suspendida</dt>
                <dd>
                  {s.vecesSuspendida} {s.vecesSuspendida === 1 ? "vez" : "veces"}
                </dd>
              </>
            ) : null}
          </dl>
        </div>
        {propio || !activa ? null : <MarcaPrioritaria s={s} hoy={hoy} zona={zona} />}
        {s.observaciones ? (
          <div className="cs-sec">
            <h3>Observaciones del médico</h3>
            <div className="cs-comp whitespace-pre-line" data-observaciones="">
              {s.observaciones}
            </div>
          </div>
        ) : null}
        {telefono ? null : (
          <>
            <div className="cs-sec">
              <h3>Diagnóstico</h3>
              <div className="cs-bloque">
                <span className="cs-cod">CIE-10 {s.diagnosticoCie10}</span>
                {catalogoDx}
              </div>
              {s.diagnosticoComplemento ? (
                <div className="cs-comp">
                  <b>Complemento del médico</b>
                  {s.diagnosticoComplemento}
                </div>
              ) : (
                // 1136: registro de antes sin complemento (se muestra el nombre oficial).
                <div className="cs-comp" data-sin-complemento="">
                  <b>{SIN_COMPLEMENTO}</b>
                </div>
              )}
            </div>
            <div className="cs-sec">
              <h3>Cirugía propuesta</h3>
              <div className="cs-bloque">
                <span className="cs-cod">CIE-9 {s.procedimientoCie9}</span>
                {catalogoCx}
              </div>
              {s.procedimientoComplemento ? (
                <div className="cs-comp">
                  <b>Complemento del médico</b>
                  {s.procedimientoComplemento}
                </div>
              ) : (
                // 1136: registro de antes sin complemento (se muestra el nombre oficial).
                <div className="cs-comp" data-sin-complemento="">
                  <b>{SIN_COMPLEMENTO}</b>
                </div>
              )}
            </div>
          </>
        )}
        {propio && activa ? null : (
          <div className="cs-sec">
            <h3>{propio ? "Protocolo" : "Protocolo (declarado por el médico)"}</h3>
            {activa ? (
              <div className="me-panel">
                {s.estudios?.piso ? (
                  <p className="cs-nota">{textoInternado(s.estudios.piso)}. Se leen de Piso.</p>
                ) : null}
                <AvisoEstudios e={estudios} />
                <Estudios e={estudios} />
              </div>
            ) : (
              <table className="cs-ptab">
                <tbody>
                  {p.puntos.map((x) => (
                    <tr key={x.punto}>
                      <td>{NOMBRE_PUNTO[x.punto]}</td>
                      <td>{fechaMes(x.fecha)}</td>
                      <td>vence {fechaMes(x.vence)}</td>
                      <td>
                        <span className="cs-pt" data-estado={x.estado}>
                          {ETIQUETA_PUNTO[x.estado]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="cs-nota" style={{ marginTop: 6 }}>
              Vigencias de consulta externa: laboratorios {vigencias.laboratorios}{" "}
              {vigencias.laboratorios === 1 ? "mes" : "meses"}, VPO {vigencias.vpo}{" "}
              {vigencias.vpo === 1 ? "mes" : "meses"}, VPA {vigencias.vpa}{" "}
              {vigencias.vpa === 1 ? "mes" : "meses"}.
            </div>
          </div>
        )}
        <div className="cs-sec">
          <h3>Material y sangre</h3>
          <dl className="cs-kv">
            <dt>Material</dt>
            <dd>
              {s.requiereMaterial && s.material ? (
                <>
                  {ETIQUETA_MATERIAL[s.material.estado]}
                  <br />
                  <span className="cs-nota">{s.material.nombre}</span>
                </>
              ) : (
                "No requiere"
              )}
            </dd>
            <dt>Sangre</dt>
            <dd>
              {s.sangre
                ? `${s.sangre.paquetes} paquete${s.sangre.paquetes === 1 ? "" : "s"} globular${
                    s.sangre.paquetes === 1 ? "" : "es"
                  } · ${s.sangre.tipo === "sin_tipificar" ? "sin tipificar" : s.sangre.tipo.replace("-", "−")}`
                : "No requiere"}
            </dd>
          </dl>
        </div>
        {activa && !s.estudios?.piso ? null : (
          <div className="cs-sec">
            <h3>Archivos</h3>
            <Archivos solicitudId={s.solicitudId} hay={s.archivos} />
          </div>
        )}
        <div className="cs-sec">
          <h3>Historial</h3>
          <ol className="cs-hist" data-historial="">
            {s.historial.map((h, k) => (
              <li
                key={`${h.tipo}-${h.en}-${k}`}
                data-ultimo={k === s.historial.length - 1 ? "" : undefined}
              >
                {TEXTO_EVENTO[h.tipo]}
                {h.texto ? ` · ${h.texto}` : ""}
                <span>
                  {[
                    fechaDiaMes(diaEnZona(h.en, zona)),
                    h.tipo === "programada" && h.fecha
                      ? `para el ${diaCorto(h.fecha)}${h.inicio ? ` · ${hora(h.inicio, zona)}` : ""}`
                      : null,
                    h.por,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ol>
        </div>
        {propio?.final ? <div className="cs-sec">{propio.final}</div> : null}
      </div>
      {estudios.hayAlgo ? (
        <div className="cs-acciones">
          <BarraGuardar e={estudios} />
        </div>
      ) : propio ? null : sinFecha ? (
        <div className="cs-acciones" data-acciones="">
          {quitando ? (
            <QuitarDeLaCola
              s={s}
              alVolver={() => setQuitando(false)}
              alQuitar={(motivo) => {
                setQuitando(false);
                alQuitar?.(motivo);
              }}
            />
          ) : (
            <div className="cs-acc">
              <button
                type="button"
                className="cs-boton"
                data-tipo="peligro"
                onClick={() => setQuitando(true)}
                data-quitar=""
              >
                Quitar de la cola
              </button>
              <EnlaceTransicion
                href={`${RUTA_QUIROFANO}?programar=${s.cirugiaId}`}
                transicion="avanzar"
                className="cs-boton"
                data-tipo="principal"
                data-programar=""
              >
                {s.estado === "suspendida" ? "Reprogramar" : "Programar"}
              </EnlaceTransicion>
            </div>
          )}
        </div>
      ) : s.estado === "programada" && s.fechaCirugia ? (
        <div className="cs-acciones" data-acciones="">
          <div className="cs-acc">
            <EnlaceTransicion
              href={`${RUTA_QUIROFANO}?vista=dia&fecha=${s.fechaCirugia}`}
              transicion="avanzar"
              className="cs-boton"
              data-ver-tablero=""
            >
              {telefono ? "Ver en el calendario" : "Ver en el tablero"}
            </EnlaceTransicion>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Teléfono: diagnóstico y cirugía como los escribió el médico (su complemento), con el código al
 * lado y nunca el nombre del catálogo.
 */
function CirugiaTelefono({ s }: { s: SolicitudServicio }) {
  return (
    <div className="cs-sec cs-cx-tel" data-cirugia-telefono="">
      <h3>Diagnóstico</h3>
      <p>
        {s.diagnosticoComplemento || SIN_COMPLEMENTO}{" "}
        <span className="cs-cod">{s.diagnosticoCie10}</span>
      </p>
      <h3>Cirugía</h3>
      <p data-cirugia="">
        {s.procedimientoComplemento || SIN_COMPLEMENTO}{" "}
        <span className="cs-cod">{s.procedimientoCie9}</span>
      </p>
    </div>
  );
}

/** Los archivos del protocolo, solo para verlos. */
export function Archivos({ solicitudId, hay }: { solicitudId: string; hay: number }) {
  const [archivos, setArchivos] = useState<ArchivoDeSolicitud[] | null>(hay ? null : []);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!hay) return;
    let vigente = true;
    soloLeer(archivosDeSolicitudAccion, solicitudId)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: SIN_RESPUESTA })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setArchivos(r.valor);
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, [solicitudId, hay]);
  async function ver(id: string) {
    const r = await sinCambiarLoVisto(abrirArchivoExterna, id);
    if (r.ok) window.open(r.valor.url, "_blank", "noopener,noreferrer");
    else setError(r.error);
  }
  const vivos = (archivos ?? []).filter((a) => !a.anulado);
  return (
    <div className="cs-arch" data-archivos="">
      {archivos === null && !error ? <span className="cs-nota">Cargando…</span> : null}
      {archivos !== null && !vivos.length ? (
        <span className="cs-nota">El médico no subió archivos.</span>
      ) : null}
      {vivos.length
        ? PUNTOS_PROTOCOLO.map((k: PuntoProtocolo) => {
            const delPunto = vivos.filter((a) => a.punto === k);
            if (!delPunto.length) return null;
            return (
              <div key={k} className="cs-arch-fila" data-archivos-punto={k}>
                <span>{NOMBRE_PUNTO[k]}</span>
                {delPunto.map((a, n) => (
                  <button
                    key={a.archivoId}
                    type="button"
                    className="cs-ver"
                    onClick={() => ver(a.archivoId)}
                  >
                    <Icono nombre="documento" tamano={13} />
                    Ver{delPunto.length > 1 ? ` ${n + 1}` : ""}
                  </button>
                ))}
              </div>
            );
          })
        : null}
      {error ? <span className="cs-error">{error}</span> : null}
    </div>
  );
}

/** «hoy, 17:34» · «ayer, 09:10» · «el 26 de diciembre, 12:05». */
function cuando(instante: string, hoy: string, zona: string): string {
  const dia = diaEnZona(instante, zona);
  const hace = diasEntre(dia, hoy);
  const texto = hace === 0 ? "hoy" : hace === 1 ? "ayer" : `el ${fechaDiaMes(dia)}`;
  return `${texto}, ${hora(instante, zona)}`;
}

/** La jefatura la marca como prioritaria de un toque, y se quita igual (Ángel, 29-dic). */
function MarcaPrioritaria({ s, hoy, zona }: { s: SolicitudServicio; hoy: string; zona: string }) {
  const [enviando, setEnviando] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const puesta = s.prioritariaEn !== null;
  const cambiar = async (si: boolean) => {
    if (enviando !== null) return;
    setEnviando(si);
    setError(null);
    const r = await marcarSolicitudPrioritaria(s.cirugiaId, si).catch(noSabemos);
    if (!r.ok) setError(r.error);
    setEnviando(null);
  };
  return (
    <div className="cs-sec" data-marca-prioritaria="">
      <Interruptor
        etiqueta={<span className="font-semibold">Marcar como prioritaria</span>}
        descripcion={
          s.prioritariaEn
            ? `La marcó la jefatura ${cuando(s.prioritariaEn, hoy, zona)}`
            : "Va al principio de consulta externa."
        }
        checked={enviando ?? puesta}
        onChange={(e) => void cambiar(e.target.checked)}
      />
      {error ? (
        <p className="cs-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function QuitarDeLaCola({
  s,
  alVolver,
  alQuitar,
}: {
  s: SolicitudServicio;
  alVolver: () => void;
  alQuitar: (motivo: string) => void;
}) {
  const [elegido, setElegido] = useState<string | null>(null);
  const [otro, setOtro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const motivo = motivoDeRetiro(elegido, otro);
  async function quitar() {
    if (!motivo || enviando) return;
    setEnviando(true);
    setError(null);
    const r = await retirarSolicitudExterna(s.cirugiaId, motivo, s.version);
    setEnviando(false);
    if (!r.ok) setError(r.error);
    else alQuitar(motivo);
  }
  return (
    <section
      aria-label={`Quitar de la cola a ${s.paciente}`}
      data-quitar-motivos=""
      className="flex flex-col gap-2"
    >
      <p className="cs-nota">
        ¿Por qué sale de la cola? Queda en el historial y el médico lo verá.
      </p>
      <div className="cs-motivos" role="radiogroup" aria-label="Motivo">
        {[...MOTIVOS_QUITAR, "Otro"].map((m) => (
          <label key={m}>
            <input
              type="radio"
              name="motivo-quitar"
              value={m}
              checked={elegido === m}
              onChange={() => {
                setElegido(m);
                setError(null);
              }}
            />
            {m}
          </label>
        ))}
        {elegido === "Otro" ? (
          <textarea
            autoFocus
            placeholder="Escribe el motivo"
            aria-label="Motivo"
            maxLength={MOTIVO_RETIRO_MAX}
            value={otro}
            onChange={(e) => setOtro(e.target.value)}
          />
        ) : null}
      </div>
      {error ? (
        <p className="cs-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cs-acc">
        <button type="button" className="cs-boton" onClick={alVolver} disabled={enviando}>
          Volver
        </button>
        <button
          type="button"
          className={clases("cs-boton")}
          data-tipo="peligro-lleno"
          disabled={!motivo || enviando}
          onClick={quitar}
          data-confirmar-quitar=""
        >
          {enviando ? "Quitando…" : "Quitar de la cola"}
        </button>
      </div>
    </section>
  );
}
