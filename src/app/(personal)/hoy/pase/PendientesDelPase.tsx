"use client";

/**
 * Pestaña «Pendientes» de la tarjeta del pase (p16; maqueta aprobada). Ángel: «desde el pase de
 * visita se debe de poder actualizar literalmente el paciente sin tener que ir al censo y abrir su
 * tarjeta» y «Jefe, médico de base y residente deben poder completar pendientes desde el pase».
 *
 *  - El pendiente simple se completa con UN toque en su círculo (el mismo de Pendientes, p9): se ve
 *    palomeado y el aviso trae «Deshacer» y «Evidencia» (`piso.resolver`, las reglas de siempre). Lo
 *    hecho espera un momento en su lugar, como en Pendientes: un segundo toque no completa otro.
 *  - Lo que se cumple con un trámite dice su verbo («Abrir», «Contestar», «Capturar», «Imprimir»…)
 *    y abre su hoja o su pantalla; al volver de un embudo, el pase sigue en la misma cama.
 *  - El clip agrega evidencia (cámara o galería) a cualquier pendiente.
 *  - Tocar el texto abre su detalle: quién lo pidió, desde cuándo, asignación, y ahí «Asignar».
 *  - Los tres completan igual (la base lo permite al médico de base desde 1000).
 *  - «Agregar pendiente…» en línea: lo escrito queda como pendiente simple; «Tipo y opciones» abre
 *    la hoja completa con lo escrito.
 *  - «Hecho desde el último pase»: lo cerrado desde el pase anterior, con su resultado, para
 *    corroborarlo de un vistazo (la misma definición de la ficha, `desdeElUltimoPase`).
 */
import { useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Boton, clases, EnlaceTransicion, FilaLista, Icono, Lista, Modal } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  deAlta,
  destinoDePendiente,
  desdeElUltimoPase,
  ETIQUETA_PENDIENTE,
  fotoAlRecabar,
  haceCuanto,
  impresionQueRegresa,
  sePalomea,
  seRecabaConUnToque,
  textoPendiente,
  textoResultado,
  type PendienteAbierto,
  type RenglonHistorial,
} from "@/lib/dominio/censo";
import { yaEgreso } from "@/lib/dominio/pase/en-vivo";
import { accionDeRenglon, cuandoCorto, ordenarPendientesDelPase } from "@/lib/dominio/pase/pase";
import { useEnCaminoDe } from "../../_piso/en-camino";
import { envioSimple } from "../../_piso/Ficha";
import { RenglonGuardando } from "../../_piso/RenglonGuardando";
import { lineaDelTiempo } from "../../_piso/CicloPendiente";
import { contextoPendiente, usePiso } from "../../_piso/contexto";
import { NoSalioLaHoja } from "../../_piso/formatos/HojaRecienImpresa";
import { DetallePendiente } from "../../_piso/HistorialPendientes";
import { useSeAsienta } from "../../_piso/se-asienta";
import { useHistorialPase } from "./datos-historial";

const ROTULO =
  "flex items-baseline justify-between gap-2 text-leyenda-2 font-bold tracking-[0.05em] text-texto-terciario uppercase";

/** Un pendiente con su paciente, como estaban en la última lectura que lo trajo abierto. */
interface Fila {
  p: PacienteDelCenso;
  x: PendienteAbierto;
}

/** Lo de la lectura en el orden en que ya estaba, y lo que dejó de venir (salvo si volvió: «Deshacer»). */
function juntar(antes: readonly Fila[], p: PacienteDelCenso): Fila[] {
  const original = (x: PendienteAbierto) => x.nacio_de ?? x.id;
  const ahora = new Map(p.pendientes.map((x) => [x.id, x]));
  const originales = new Set(p.pendientes.map(original));
  return [
    ...antes.flatMap((f) => {
      const x = ahora.get(f.x.id);
      if (x) return [{ p, x }];
      return originales.has(original(f.x)) ? [] : [f];
    }),
    ...p.pendientes.filter((x) => !antes.some((f) => f.x.id === x.id)).map((x) => ({ p, x })),
  ];
}

/** Los abiertos y, por un momento, lo recién hecho en el mismo lugar (`useSeAsienta`). */
function useFilas(p: PacienteDelCenso, raiz: RefObject<HTMLElement | null>) {
  const piso = usePiso();
  const [conocidas, setConocidas] = useState(() => ({ p, filas: juntar([], p) }));
  if (conocidas.p !== p) setConocidas({ p, filas: juntar(conocidas.filas, p) });
  const abierto = (x: PendienteAbierto) => p.pendientes.includes(x) && !piso.oculto(x.id);
  const { enSuLugar, props } = useSeAsienta(
    raiz,
    conocidas.filas.map(({ x }) => ({ id: x.id, estado: abierto(x) ? "abierto" : "cerrado" })),
  );
  const porId = new Map(conocidas.filas.map((f) => [f.x.id, f]));
  const filas = ordenarPendientesDelPase(
    conocidas.filas.map((f) => f.x).filter((x) => abierto(x) || enSuLugar.has(x.id)),
  ).map((x) => ({ ...porId.get(x.id)!, quieto: !abierto(x) }));
  return { filas, abiertos: filas.filter((f) => !f.quieto), props };
}

export function SeccionPendientes({
  p,
  actual,
  egresado,
  conTitulo,
  alAbrirFicha,
  alAgregar,
  alCorregir,
  resaltados,
  ahora,
  hoy,
  zona,
}: {
  p: PacienteDelCenso;
  /** La tarjeta de en medio (las de los lados no reciben foco ni piden su historial). */
  actual: boolean;
  /** Egresó mientras se veía: ya no se le agrega nada, y lo escrito se queda. */
  egresado: boolean;
  /** «Pendientes · N» arriba (cuando no hay pestañas). */
  conTitulo: boolean;
  alAbrirFicha: () => void;
  /** «Tipo y opciones…»: la hoja completa de agregar, con lo escrito. */
  alAgregar: (texto: string) => void;
  alCorregir: () => void;
  resaltados?: ReadonlySet<string>;
  ahora: string;
  /** Día de guardia (AAAA-MM-DD) en la zona de la unidad. */
  hoy: string;
  zona: string | null;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const { filas, abiertos, props: asentada } = useFilas(p, raiz);
  const guardandose = useEnCaminoDe(p);
  const [detalle, setDetalle] = useState<PendienteAbierto | null>(null);
  return (
    <div ref={raiz} data-bloque-pendientes="" className="flex flex-col" {...asentada}>
      {conTitulo ? (
        <div className={clases(ROTULO, "mb-0.5")}>
          <span>Pendientes · {abiertos.length}</span>
          <button
            type="button"
            tabIndex={actual ? 0 : -1}
            onClick={alAbrirFicha}
            className="boton-resorte text-pie font-semibold tracking-normal text-acento normal-case"
          >
            Ficha
          </button>
        </div>
      ) : null}
      {filas.length === 0 && guardandose.length === 0 ? (
        <p
          data-sin-pendientes=""
          className="flex items-center gap-2.5 py-3 text-subencabezado text-texto-secundario"
        >
          <i aria-hidden="true" className="size-[9px] rounded-full bg-verde" />
          Sin pendientes abiertos. Agrega lo que salga en el pase.
        </p>
      ) : (
        <ul data-caja-pendientes="" aria-label={`Pendientes de ${p.paciente.nombre}`}>
          {filas.map(({ p: de, x, quieto }, i) => (
            <RenglonDelPase
              key={x.id}
              p={de}
              x={x}
              quieto={quieto}
              primero={i === 0}
              actual={actual}
              alCorregir={alCorregir}
              alDetalle={() => setDetalle(x)}
              resaltar={resaltados?.has(x.id) ?? false}
            />
          ))}
          {guardandose.map((x) => (
            <RenglonGuardando
              key={x.id}
              x={x}
              className="min-h-[50px]"
              columna="-ml-1.5 mr-1.5 size-11"
            />
          ))}
        </ul>
      )}
      <AgregarEnLinea p={p} actual={actual} egresado={egresado} alMasOpciones={alAgregar} />
      {actual ? <HechoDesdeElPase p={p} ahora={ahora} hoy={hoy} zona={zona} /> : null}
      <HojaPendienteAbierto
        p={p}
        x={detalle && abiertos.some((f) => f.x.id === detalle.id) ? detalle : null}
        alCerrar={() => setDetalle(null)}
        alCorregir={alCorregir}
        alAbrirFicha={alAbrirFicha}
      />
    </div>
  );
}

/** Lo que hace el renglón de un pendiente abierto, según quién mira (también lo usa su detalle). */
function useRenglon(p: PacienteDelCenso, x: PendienteAbierto) {
  const piso = usePiso();
  const router = useRouter();
  const texto = p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo];
  const accion = accionDeRenglon(x, p.estancia_id);
  const contexto = contextoPendiente(p, x);
  const destino = destinoDePendiente(x, p.estancia_id);
  // El círculo: lo que se da por hecho con un toque (sin trámite de por medio); también recabar algo
  // sin números ni foto (la firma), como en Pendientes. Una imagen abre su hoja de fotos (Ángel, 26 dic).
  const imagen = fotoAlRecabar(x) !== null;
  const recaba =
    accion.como === "resolver" &&
    sePalomea(x) &&
    !contexto.hilo &&
    (imagen || seRecabaConUnToque({ ...x, exigeFoto: contexto.exigeFoto }));
  const circulo =
    recaba || (accion.como === "resolver" && accion.etiqueta === "Hecho" && sePalomea(x));
  const directo = circulo && !contexto.exigeFoto && !contexto.hilo;
  const resolver = (opciones?: Parameters<typeof piso.resolver>[3]) =>
    piso.resolver(x.id, texto, contexto, opciones);
  const completar = () => resolver({ directo: recaba });
  const hacer = () => {
    if (accion.como === "embudo" && accion.ruta) router.push(accion.ruta);
    else resolver({ yaLlego: true });
  };
  const evidencia = () => {
    if (circulo && x.tipo === "otro") {
      resolver({ conEvidencia: true });
      return;
    }
    piso.evidencia({
      pendienteId: x.id,
      estanciaId: p.estancia_id,
      tipo: x.tipo,
      texto,
      paciente: p.paciente.nombre,
      conNota: false,
    });
  };
  return {
    texto,
    accion,
    contexto,
    destino,
    circulo,
    imagen,
    recaba,
    directo,
    completar,
    resolver,
    hacer,
    evidencia,
  };
}

const CLASE_TRAMITE =
  "boton-resorte relative inline-flex min-h-[30px] items-center rounded-full bg-acento-suave px-3 text-pie font-bold whitespace-nowrap text-acento after:absolute after:-inset-1 after:content-['']";

function RenglonDelPase({
  p,
  x,
  quieto,
  primero,
  actual,
  alCorregir,
  alDetalle,
  resaltar,
}: {
  p: PacienteDelCenso;
  x: PendienteAbierto;
  /** Ya no está abierto, pero sigue un momento en su lugar y del mismo alto, sin hacer nada al tocarlo. */
  quieto: boolean;
  primero: boolean;
  actual: boolean;
  alCorregir: () => void;
  alDetalle: () => void;
  resaltar: boolean;
}) {
  const piso = usePiso();
  const r = useRenglon(p, x);
  const foco = actual ? 0 : -1;
  // Lo cerró quien mira; si no, lo cerró otra persona y aquí solo se sabe que ya no está.
  const hecho = quieto && piso.oculto(x.id);
  const detalle = [
    x.prioritario ? "Prioritario" : null,
    lineaDelTiempo(x) ?? `Desde ${haceCuanto(x.nacio_en ?? x.creado_en)}`,
    x.asignacion ? `Para ${x.asignacion.paraMi ? "ti" : x.asignacion.a.nombre}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const tramite = r.circulo ? null : r.accion.como === "embudo" && r.accion.ruta ? (
    <EnlaceTransicion
      href={r.accion.ruta}
      transicion="presentar"
      data-renglon-accion="embudo"
      aria-label={`${r.accion.etiqueta}: ${r.texto}`}
      tabIndex={foco}
      className={CLASE_TRAMITE}
    >
      {r.accion.etiqueta}
    </EnlaceTransicion>
  ) : (
    <button
      type="button"
      data-renglon-accion={r.accion.como}
      aria-label={`${r.accion.etiqueta}: ${r.texto}`}
      tabIndex={foco}
      onClick={() => (r.accion.como === "diagnostico" ? alCorregir() : r.hacer())}
      className={CLASE_TRAMITE}
    >
      {r.accion.etiqueta}
    </button>
  );
  return (
    <li
      data-renglon-pase={x.id}
      data-en-vivo={resaltar ? "" : undefined}
      data-vigente={x.id}
      data-quieto={quieto ? "" : undefined}
      className={clases(
        "relative grid min-h-[50px] grid-cols-[44px_minmax(0,1fr)_auto] items-center",
        !primero &&
          "before:absolute before:top-0 before:right-0 before:left-11 before:border-t-[0.5px] before:border-separador before:content-['']",
        resaltar && "resalte-en-vivo -mx-1.5 px-1.5",
      )}
    >
      {r.circulo ? (
        <button
          type="button"
          data-circulo=""
          data-completar={quieto ? undefined : ""}
          data-renglon-accion={quieto ? undefined : "resolver"}
          aria-disabled={quieto || undefined}
          aria-label={`${quieto ? (hecho ? "Hecho" : "Ya no está abierto") : "Marcar hecho"}: ${r.texto}`}
          tabIndex={foco}
          onClick={quieto ? undefined : () => (r.directo ? r.completar() : r.resolver())}
          className="group/circ -ml-1.5 inline-flex size-11 items-center justify-center rounded-full"
        >
          <span
            className={clases(
              "inline-flex size-6 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] duration-(--duracion-rapida) ease-resorte",
              hecho
                ? "scale-110 border-verde bg-verde text-white"
                : clases(
                    "text-transparent",
                    !quieto &&
                      "group-hover/circ:border-verde group-active/circ:scale-90 group-active/circ:bg-verde-suave",
                    x.prioritario ? "border-rojo" : "border-borde-control",
                  ),
            )}
          >
            <Icono nombre="cheque" tamano={14} grosor={3.2} />
          </span>
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="-ml-1.5 inline-flex size-11 items-center justify-center"
        >
          <span
            className={clases(
              "inline-flex size-6 items-center justify-center rounded-[7px]",
              x.prioritario ? "bg-rojo-suave text-rojo-texto" : "bg-relleno text-texto-secundario",
            )}
          >
            <Icono
              nombre={
                r.accion.etiqueta === "Contestar"
                  ? "pregunta"
                  : r.accion.etiqueta === "Capturar"
                    ? "matraz"
                    : r.destino
                      ? "flecha-derecha"
                      : "documento"
              }
              tamano={14}
              grosor={2}
            />
          </span>
        </span>
      )}
      <button
        type="button"
        tabIndex={foco}
        onClick={quieto ? undefined : alDetalle}
        aria-disabled={quieto || undefined}
        aria-label={`Ver detalle: ${r.texto}`}
        className={clases("min-w-0 py-1.5 text-left transition-opacity", quieto && "opacity-45")}
      >
        <b className="block text-cuerpo leading-tight font-semibold text-pretty text-texto">
          {r.texto}
        </b>
        <small
          suppressHydrationWarning
          className={clases(
            "mt-px block truncate text-pie",
            x.prioritario ? "text-rojo-texto" : "text-texto-secundario",
          )}
        >
          {quieto ? (hecho ? "Hecho" : "Ya no está abierto") : detalle}
        </small>
      </button>
      <span className={clases("flex items-center gap-0.5 pl-1.5", quieto && "invisible")}>
        {tramite}
        {!r.destino ? (
          <button
            type="button"
            data-foto=""
            tabIndex={foco}
            aria-label={`Agregar evidencia: ${r.texto}`}
            title="Agregar evidencia"
            onClick={r.evidencia}
            className="boton-resorte inline-flex size-[38px] items-center justify-center rounded-full text-texto-terciario hover:bg-relleno"
          >
            <Icono nombre="clip" tamano={19} grosor={1.8} />
          </button>
        ) : null}
      </span>
    </li>
  );
}

/** «Agregar pendiente…» sin salir de la tarjeta. */
function AgregarEnLinea({
  p,
  actual,
  egresado,
  alMasOpciones,
}: {
  p: PacienteDelCenso;
  actual: boolean;
  egresado: boolean;
  alMasOpciones: (texto: string) => void;
}) {
  const piso = usePiso();
  const [texto, setTexto] = useState("");
  const [guardando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const limpio = texto.trim();
  function agregar() {
    if (!limpio || guardando || egresado) return;
    // El médico de base pide a su nombre y asigna: la hoja completa (con «Para»).
    if (piso.rol === "medico_base") {
      alMasOpciones(limpio);
      setTexto("");
      return;
    }
    const envio = envioSimple(piso, p.estancia_id, { texto: limpio });
    // De alta: sigue «¿Se difiere el alta?», que necesita que el pendiente ya exista.
    if (deAlta(p))
      return envio.esperando(iniciar, (r) => {
        if (!r.ok) return setError(r.error);
        setTexto("");
        piso.preguntarSiDifiere(p, r.id ?? undefined);
      });
    const noSalio = envio.alMomento({
      estanciaId: p.estancia_id,
      paciente: p.paciente.nombre,
      prioritario: false,
      antes: new Set(p.pendientes.map((x) => x.id)),
      // Si no se guarda, lo dice el aviso con lo escrito: aquí ya se puede estar escribiendo otro.
      regresar: () => false,
    });
    setError(noSalio);
    if (!noSalio) setTexto("");
  }
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <form
        data-agregar-en-linea=""
        onSubmit={(e) => {
          e.preventDefault();
          agregar();
        }}
        className="flex min-h-[42px] items-center gap-2 rounded-xl bg-superficie-hundida pr-1.5 pl-3"
      >
        <input
          type="text"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setError(null);
          }}
          tabIndex={actual ? 0 : -1}
          maxLength={300}
          enterKeyHint="done"
          autoComplete="off"
          placeholder="Agregar pendiente…"
          aria-label={`Agregar pendiente a ${p.paciente.nombre}`}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-cuerpo text-texto outline-none placeholder:text-texto-terciario"
        />
        <button
          type="submit"
          disabled={!limpio || guardando || egresado}
          tabIndex={actual ? 0 : -1}
          className="boton-resorte min-h-8 shrink-0 rounded-full bg-acento-solido px-3 text-pie font-semibold text-sobre-acento disabled:bg-relleno-fuerte disabled:text-texto-terciario"
        >
          {guardando ? "Guardando…" : "Agregar"}
        </button>
      </form>
      {error || (egresado && texto) ? (
        <p role="alert" className="px-1 text-pie text-rojo-texto">
          {egresado ? `${yaEgreso(p.paciente.nombre)} Lo escrito no se guardó.` : error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={egresado}
        tabIndex={actual ? 0 : -1}
        onClick={() => {
          alMasOpciones(limpio);
          setTexto("");
        }}
        className="boton-resorte self-start px-1 text-pie font-semibold text-acento"
      >
        Tipo, para quién y más opciones…
      </button>
    </div>
  );
}

/** «Hecho desde el último pase · N», plegable, con el resultado de cada uno. */
function HechoDesdeElPase({
  p,
  ahora,
  hoy,
  zona,
}: {
  p: PacienteDelCenso;
  ahora: string;
  hoy: string;
  zona: string | null;
}) {
  const piso = usePiso();
  const { datos, releer } = useHistorialPase(p.estancia_id);
  const [abierto, setAbierto] = useState(true);
  const [elegido, setElegido] = useState<RenglonHistorial | null>(null);
  const desde = datos?.historial ? desdeElUltimoPase(datos.historial) : null;
  if (!desde || desde.renglones.length === 0) return null;
  return (
    <section
      data-hecho-desde-el-pase=""
      aria-label="Hecho desde el último pase"
      className="mt-2 rounded-[14px] bg-verde-suave px-2.5 pt-0.5 pb-1"
    >
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto((a) => !a)}
        className="flex min-h-10 w-full items-center gap-2 text-subencabezado font-semibold text-verde-texto"
      >
        <Icono nombre="cheque" tamano={15} grosor={3} />
        <span className="flex-1 text-left">
          Hecho desde el último pase · {desde.renglones.length}
        </span>
        <Icono
          nombre="chevron-derecha"
          tamano={14}
          grosor={2.6}
          className={clases(
            "transition-transform duration-(--duracion-rapida) ease-resorte",
            abierto ? "rotate-90" : "",
          )}
        />
      </button>
      {abierto ? (
        <ul>
          {desde.renglones.map((r, i) => {
            const t = textoPendiente(r);
            const res = textoResultado(r);
            const noAplica = r.estado === "cancelado" || r.cierre_decision === "no_aplica";
            return (
              <li
                key={r.id}
                className={clases(
                  "grid min-h-11 grid-cols-[32px_minmax(0,1fr)_auto] items-center",
                  i > 0 && "border-t-[0.5px] border-verde-texto/20",
                )}
              >
                <span
                  aria-hidden="true"
                  className={clases(
                    "inline-flex size-[22px] items-center justify-center rounded-full text-white",
                    noAplica ? "bg-texto-terciario" : "bg-verde",
                  )}
                >
                  <Icono nombre={noAplica ? "menos" : "cheque"} tamano={12} grosor={3.2} />
                </span>
                <button
                  type="button"
                  onClick={() => setElegido(r)}
                  aria-label={`Ver: ${t}`}
                  className="min-w-0 py-1.5 text-left"
                >
                  <b className="block truncate text-subencabezado font-medium text-texto-secundario">
                    {t}
                  </b>
                  <small className="block truncate text-pie text-texto-secundario">
                    {[
                      noAplica ? "No aplica" : res,
                      r.cerrado_por?.nombre ?? null,
                      r.cerrado_en ? cuandoCorto(r.cerrado_en, ahora, zona).toLowerCase() : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </button>
                {!noAplica ? (
                  <button
                    type="button"
                    aria-label={`Agregar evidencia: ${t}`}
                    onClick={() =>
                      piso.evidencia({
                        pendienteId: r.id,
                        estanciaId: p.estancia_id,
                        tipo: r.tipo,
                        texto: t,
                        paciente: p.paciente.nombre,
                        conNota: piso.completa,
                      })
                    }
                    className="boton-resorte inline-flex size-[38px] items-center justify-center rounded-full text-verde-texto"
                  >
                    <Icono nombre="clip" tamano={18} grosor={1.8} />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      <DetallePendiente
        r={elegido}
        alCerrar={() => setElegido(null)}
        estanciaId={p.estancia_id}
        paciente={p.paciente.nombre}
        alCambiar={releer}
        reloj={{ hoy, zona }}
      />
    </section>
  );
}

/** El detalle de un pendiente abierto: quién, desde cuándo, y sus acciones (aquí, «Asignar»). */
function HojaPendienteAbierto({
  p,
  x,
  alCerrar,
  alCorregir,
  alAbrirFicha,
}: {
  p: PacienteDelCenso;
  x: PendienteAbierto | null;
  alCerrar: () => void;
  alCorregir: () => void;
  alAbrirFicha: () => void;
}) {
  return (
    <Modal
      abierto={x !== null}
      alCerrar={alCerrar}
      titulo={x ? (p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo]) : ""}
      descripcion={`${p.cama ? `Cama ${p.cama} · ` : ""}${p.paciente.nombre}`}
      tamano="chico"
    >
      {x ? (
        <CuerpoPendienteAbierto
          p={p}
          x={x}
          alCerrar={alCerrar}
          alCorregir={alCorregir}
          alAbrirFicha={alAbrirFicha}
        />
      ) : null}
    </Modal>
  );
}

function CuerpoPendienteAbierto({
  p,
  x,
  alCerrar,
  alCorregir,
  alAbrirFicha,
}: {
  p: PacienteDelCenso;
  x: PendienteAbierto;
  alCerrar: () => void;
  alCorregir: () => void;
  alAbrirFicha: () => void;
}) {
  const piso = usePiso();
  const r = useRenglon(p, x);
  const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
  const despues = (f: () => void) => () => {
    alCerrar();
    f();
  };
  const filas: { titulo: string; valor: ReactNode }[] = [
    { titulo: "Estado", valor: x.prioritario ? "Abierto · prioritario" : "Abierto" },
    ...(x.creado_por?.nombre ? [{ titulo: "Lo pidió", valor: x.creado_por.nombre }] : []),
    {
      titulo: "Desde",
      valor: lineaDelTiempo(x) ?? haceCuanto(x.nacio_en ?? x.creado_en),
    },
    ...(x.asignacion
      ? [
          {
            titulo: "Asignado a",
            valor: x.asignacion.paraMi ? "Ti" : x.asignacion.a.nombre,
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-3 pb-3" data-detalle-pendiente-pase="">
      <Lista>
        {filas.map((f) => (
          <FilaLista key={f.titulo} titulo={f.titulo} valor={f.valor} />
        ))}
      </Lista>
      <div className="grid grid-cols-2 gap-2">
        {r.circulo ? (
          <Boton icono="cheque" onClick={despues(r.completar)} data-hecho-detalle="">
            Hecho
          </Boton>
        ) : (
          <Boton
            onClick={despues(() => (r.accion.como === "diagnostico" ? alCorregir() : r.hacer()))}
          >
            {r.accion.etiqueta}
          </Boton>
        )}
        {r.recaba && !r.contexto.exigeFoto ? (
          <Boton
            variante="gris"
            onClick={despues(() => r.resolver({ sinFoto: "con-nota" }))}
            data-nota-detalle=""
          >
            {r.imagen ? "Sin foto, con nota…" : "Con nota…"}
          </Boton>
        ) : null}
        {!r.destino ? (
          <Boton variante="tintado" icono="clip" onClick={despues(r.evidencia)}>
            Evidencia
          </Boton>
        ) : null}
        {asigna ? (
          <Boton
            variante="gris"
            icono="persona-mas"
            data-asignar-detalle=""
            onClick={despues(() => piso.asignar(x.id, r.texto, r.contexto))}
          >
            Asignar a…
          </Boton>
        ) : null}
        <Boton variante="gris" onClick={despues(alAbrirFicha)}>
          Ver en la ficha
        </Boton>
      </div>
      <NoSalioLaHoja
        solicitud={x.solicitud}
        texto={r.texto}
        alElegir={(reabrir) => {
          const i = impresionQueRegresa(x.solicitud);
          if (!i) return;
          alCerrar();
          void piso.impresion.regresar(
            [{ ...i, pendienteId: x.id, nombre: `${r.texto} · ${p.paciente.nombre}` }],
            { reabrir },
          );
        }}
      />
      <p className="px-1 text-pie text-texto-secundario">
        Prioritario, «No aplica» y lo demás del pendiente están en la ficha; al cerrarla sigues en
        esta cama.
      </p>
    </div>
  );
}
